import crypto from "node:crypto";
import {
  computeAbandonedCartAnalytics,
  markAbandonedCartConvertedInTx,
} from "./abandoned-carts";
import {
  assertPaymentReconciliationPermission,
  assertWarehouseScope,
  CANONICAL_OWNER_EMAIL,
  CANONICAL_OWNER_ID,
  decryptTotpSecretAtRest,
  encryptTotpSecretAtRest,
  generateMfaRecoveryCodes,
  generateMfaTotpSecret,
  generateTotpCode,
  hashPasswordScrypt,
  hasPermission,
  isAdminProRole,
  isCanonicalOwnerEmailOrAlias,
  isCanonicalOwnerId,
  isExecutiveAdminRole,
  isOwnerRole,
  resolveEffectiveRolePermissions,
  signGuestReviewInvitationToken,
  signTrackingToken,
  verifyGuestReviewInvitationToken,
  verifyOrderTrackingTokenMatch,
  verifyTotpCode,
  verifyTotpCodeWithReplayProtection,
  verifyTrackingToken,
  type AdminSession,
} from "./auth";
import { COLOMBIAN_CARRIERS, normalizeCarrierStatus } from "./carriers";
import {
  commerceDb,
  nextCatalogRef,
  nextSequenceRef,
  sortProductsWaterFilterFirst,
} from "./db";
import {
  getSambaPetPromoCycleState,
  isWholesaleBoxVariant,
  SAMBA_PET_CAMPAIGN_CODES,
  SAMBA_PET_ROTATING_CAMPAIGNS,
} from "@/lib/utils";
import {
  computeWompiIntegritySignature,
  fetchMercadoPagoPaymentById,
  fetchWithGatewayRetry,
  fetchWompiTransactionById,
  fetchWompiTransactionsByReference,
  generateUnpredictablePaymentReference,
  inspectWompiConfiguration,
  normalizeWompiStatus,
  validateAuthoritativeOrderPayment,
} from "./payments";
import { sendOrderConfirmationEmail } from "./email";
import {
  dispatchPendingAdminPushAlerts,
  enqueueConfirmedOrderPushAlertsInTx,
  revokeAdminPushSubscriptionsForStaffInTx,
} from "./web-push";
import { RESTORED_PUBLISHED_REVIEWS, type CommerceDatabaseState } from "./seed";
import type {
  AdminModuleId,
  BusinessLine,
  CheckoutDraftLineSnapshot,
  CheckoutDraftSnapshot,
  CodCarrierSettlementStatus,
  CodDeliveryLifecycleStatus,
  CodPaymentMode,
  CodWorkflowSettings,
  CustomerAddress,
  CustomerReview,
  CustomRoleDefinition,
  Discount,
  EnterpriseProduct,
  EnterpriseVariant,
  FulfillmentStatus,
  InventoryLevel,
  InventoryMovement,
  MovementCategory,
  Order,
  OrderCodControlInfo,
  OrderFulfillmentLifecycleStatus,
  OrderItem,
  OrderTransferReconciliationInfo,
  PaymentIncident,
  PaymentLifecycleStatus,
  PaymentTransaction,
  ProductCardVisualConfig,
  ProductSustainabilityInfo,
  PurchaseOrder,
  RealtimeEventName,
  ReturnRequest,
  ReviewModerationStatus,
  RoleActionPermission,
  SensitiveFieldPermission,
  Shipment,
  ShipmentStatus,
  StaffAccount,
  StockTransfer,
  StorefrontTelemetryEvent,
  TelemetryEventType,
  TransferChannelCode,
  UserRole,
  WebhookEventLog,
} from "./types";
import type { Collection as StorefrontCollection, Product as StorefrontProduct } from "../shopify/types";

export const VIDECOL_TRANSFER_CHANNELS: Record<
  TransferChannelCode,
  {
    code: TransferChannelCode;
    label: string;
    recipientName: string;
    recipientNit: string;
    accountLabel: string;
    accountIdentifier: string;
    instructions: string;
  }
> = {
  NEQUI: {
    code: "NEQUI",
    label: "Nequi",
    recipientName: "SAMBA PET S.A.S.",
    recipientNit: "901.782.450-3",
    accountLabel: "Billetera Nequi Corporativa Samba Pet",
    accountIdentifier:
      process.env.VIDECOL_NEQUI_NUMBER?.trim() || "Nequi Samba Pet · NIT 901.782.450-3",
    instructions:
      "Envía el importe exacto en COP desde tu app Nequi al destinatario oficial SAMBA PET S.A.S. e incluye tu número de orden en la referencia.",
  },
  LLAVE_BREB: {
    code: "LLAVE_BREB",
    label: "Llave (Bre-B / Transfiya)",
    recipientName: "SAMBA PET S.A.S.",
    recipientNit: "901.782.450-3",
    accountLabel: "Llave Bre-B / Transfiya Oficial Samba Pet",
    accountIdentifier:
      process.env.VIDECOL_BREB_KEY?.trim() || "@sambapet901782450 (Llave Bre-B Oficial)",
    instructions:
      "Desde cualquier banco o billetera elige Transferir con Llave (Bre-B / Transfiya), ingresa la llave oficial de SAMBA PET S.A.S. y transfiere el valor exacto en COP.",
  },
  DAVIPLATA: {
    code: "DAVIPLATA",
    label: "DaviPlata",
    recipientName: "SAMBA PET S.A.S.",
    recipientNit: "901.782.450-3",
    accountLabel: "Billetera DaviPlata Oficial Samba Pet",
    accountIdentifier:
      process.env.VIDECOL_DAVIPLATA_NUMBER?.trim() || "DaviPlata Samba Pet · NIT 901.782.450-3",
    instructions:
      "Abre tu app DaviPlata → Pasar Plata → Ingresa el destinatario oficial SAMBA PET S.A.S. por el importe exacto en COP.",
  },
  BANCOLOMBIA: {
    code: "BANCOLOMBIA",
    label: "Bancolombia",
    recipientName: "SAMBA PET S.A.S.",
    recipientNit: "901.782.450-3",
    accountLabel: "Cuenta de Ahorros / QR Bancolombia Samba Pet",
    accountIdentifier:
      process.env.VIDECOL_BANCOLOMBIA_ACCOUNT?.trim() ||
      "Bancolombia Ahorros · SAMBA PET S.A.S. (NIT 901.782.450-3)",
    instructions:
      "Desde la App Mi Bancolombia o Sucursal Virtual transfiere el importe exacto en COP a la cuenta oficial de SAMBA PET S.A.S. (NIT 901.782.450-3).",
  },
};

export function resolveTransferChannelFromInput(
  explicitChannel?: TransferChannelCode | null,
  paymentMethodLabel?: string | null,
): TransferChannelCode {
  if (
    explicitChannel === "NEQUI" ||
    explicitChannel === "LLAVE_BREB" ||
    explicitChannel === "DAVIPLATA" ||
    explicitChannel === "BANCOLOMBIA"
  ) {
    return explicitChannel;
  }
  const upper = (paymentMethodLabel ?? "").toUpperCase();
  if (upper.includes("LLAVE") || upper.includes("BRE-B") || upper.includes("TRANSFIYA")) {
    return "LLAVE_BREB";
  }
  if (upper.includes("DAVIPLATA") || upper.includes("DAVIVIENDA")) {
    return "DAVIPLATA";
  }
  if (upper.includes("BANCOLOMBIA")) {
    return "BANCOLOMBIA";
  }
  return "NEQUI";
}

/**
 * Enforces the fundamental Shopify-level inventory accounting equation:
 *   onHand = available + committed + unavailable
 *   unavailable = reserved + damaged + qualityControl + safetyStock
 */
export function recomputeAndValidateInventoryLevel(
  level: InventoryLevel,
  allowBackorder = false,
): InventoryLevel {
  if (
    level.committed < 0 ||
    level.reserved < 0 ||
    level.damaged < 0 ||
    level.qualityControl < 0 ||
    level.safetyStock < 0 ||
    level.incoming < 0
  ) {
    throw new Error(`Cantidad negativa inválida en estado de inventario para SKU ${level.sku}.`);
  }

  level.unavailable =
    level.reserved + level.damaged + level.qualityControl + level.safetyStock;

  if (!allowBackorder && level.available < 0) {
    throw new Error(
      `Stock insuficiente para el SKU ${level.sku} en la bodega ${level.warehouseId}. No se permite inventario negativo.`,
    );
  }

  level.onHand = level.available + level.committed + level.unavailable;
  if (!allowBackorder && level.onHand < 0) {
    throw new Error(`El stock físico (En Mano) no puede ser negativo para el SKU ${level.sku}.`);
  }

  level.updatedAt = new Date().toISOString();
  return level;
}

/**
 * Expands a variant (either a direct physical SKU, an explicit pack-to-unit conversion,
 * or a BOM Bundle/Kit) into its underlying physical component variants and quantities required.
 */
export function expandVariantToPhysicalComponents(
  db: CommerceDatabaseState,
  variantId: string,
  quantity = 1,
): Array<{ variantId: string; sku: string; productId: string; quantityRequired: number }> {
  for (const product of db.products) {
    const variant = product.variants.find((v) => v.id === variantId);
    if (!variant) continue;

    // 1. Explicit pack-to-unit conversion pointing to a base stock variant
    if (
      variant.baseStockVariantId &&
      variant.baseStockVariantId !== variant.id &&
      (variant.unitsPerPack ?? 1) > 0
    ) {
      const baseVariant = product.variants.find((v) => v.id === variant.baseStockVariantId);
      if (baseVariant) {
        return [
          {
            variantId: baseVariant.id,
            sku: baseVariant.sku,
            productId: product.id,
            quantityRequired: (variant.unitsPerPack ?? 1) * quantity,
          },
        ];
      }
    }

    // 2. Multi-component BOM bundle expansion
    const bomItems = product.bundleComponents.filter(
      (b) => b.bundleVariantId === variantId,
    );

    if (bomItems.length > 0) {
      return bomItems.map((b) => {
        const compProd = db.products.find((p) =>
          p.variants.some((v) => v.id === b.componentVariantId),
        );
        return {
          variantId: b.componentVariantId,
          sku: b.componentSku,
          productId: compProd?.id ?? product.id,
          quantityRequired: b.quantityRequired * quantity,
        };
      });
    }

    return [
      {
        variantId: variant.id,
        sku: variant.sku,
        productId: product.id,
        quantityRequired: quantity,
      },
    ];
  }

  throw new Error(`Variante ${variantId} no encontrada en el catálogo.`);
}

/**
 * Calculates real-time effective available stock for a variant (including dynamic BOM bundle calculation
 * and autonomous 30-minute reservation expiration evaluation at `nowMs` even before `/admin` is opened).
 */
export function getVariantAvailableStock(
  db: CommerceDatabaseState,
  variantId: string,
  warehouseId?: string,
  nowMs = Date.now(),
): number {
  const components = expandVariantToPhysicalComponents(db, variantId, 1);

  const componentAvailabilities = components.map((comp) => {
    const levels = db.inventoryLevels.filter(
      (l) =>
        l.variantId === comp.variantId &&
        (!warehouseId || l.warehouseId === warehouseId),
    );
    const totalCompAvailable = levels.reduce((sum, l) => {
      const expiredStillActiveInWh = (db.reservations ?? [])
        .filter(
          (r) =>
            r.status === "ACTIVE" &&
            r.variantId === l.variantId &&
            r.warehouseId === l.warehouseId &&
            Date.parse(r.expiresAt) <= nowMs,
        )
        .reduce((rSum, r) => rSum + r.quantity, 0);
      const effectiveLevelAvail = l.available + Math.min(l.reserved, expiredStillActiveInWh);
      return sum + effectiveLevelAvail;
    }, 0);
    return Math.floor(totalCompAvailable / comp.quantityRequired);
  });

  return componentAvailabilities.length > 0
    ? Math.max(0, Math.min(...componentAvailabilities))
    : 0;
}

/**
 * Entrega 3.2: Identifies retired or non-food legacy accessory presentations
 * (`ACC-001`, `ACC-001-CAJA20`, archived products, or disabled variants) so they
 * remain blocked in old links, recommendations, cart additions, reorder, and cart recovery
 * while preserving historical order records intact.
 */
export function isRetiredOrBlockedPresentation(
  product?: EnterpriseProduct | null,
  variant?: EnterpriseVariant | null,
): boolean {
  if (!product || !variant) return true;
  if (product.status !== "ACTIVE" || !variant.availableForSale) return true;
  const prodRef = (product.reference ?? "").trim().toUpperCase();
  const varSku = (variant.sku ?? "").trim().toUpperCase();
  if (
    prodRef === "ACC-001" ||
    varSku === "ACC-001" ||
    varSku === "ACC-001-CAJA20" ||
    varSku.startsWith("ACC-001-")
  ) {
    return true;
  }
  return false;
}

/**
 * Entrega 3.2: Validates combined cart demand across all lines simultaneously
 * after expanding packs (`unitsPerPack` + `baseStockVariantId`) and BOM kits (`bundleComponents`)
 * into underlying physical component units per warehouse/store.
 */
export function validateCartLinesSharedComponentStock(
  db: CommerceDatabaseState,
  lines: Array<{ variantId: string; quantity: number }>,
  options?: { warehouseId?: string; nowMs?: number },
): {
  valid: boolean;
  error?: string;
  demandByComponent: Record<string, number>;
  availableByComponent: Record<string, number>;
} {
  const nowMs = options?.nowMs ?? Date.now();
  const demandMap = new Map<string, { sku: string; title: string; required: number }>();

  for (const line of lines) {
    if (!line.variantId || line.quantity <= 0) continue;
    const prod = db.products.find((p) => p.variants.some((v) => v.id === line.variantId));
    const variant = prod?.variants.find((v) => v.id === line.variantId);
    if (!prod || !variant || isRetiredOrBlockedPresentation(prod, variant)) {
      return {
        valid: false,
        error: "Una de las presentaciones seleccionadas fue retirada del catálogo y ya no está disponible para la venta.",
        demandByComponent: {},
        availableByComponent: {},
      };
    }

    if (!prod.trackInventory || prod.allowBackorder) continue;

    const expanded = expandVariantToPhysicalComponents(db, variant.id, Math.floor(line.quantity));
    for (const comp of expanded) {
      const compProd = db.products.find((p) => p.variants.some((v) => v.id === comp.variantId));
      const compVar = compProd?.variants.find((v) => v.id === comp.variantId);
      const existing = demandMap.get(comp.variantId);
      if (existing) {
        existing.required += comp.quantityRequired;
      } else {
        demandMap.set(comp.variantId, {
          sku: comp.sku,
          title: compVar ? `${compProd?.title ?? ""} (${compVar.title})` : comp.sku,
          required: comp.quantityRequired,
        });
      }
    }
  }

  const demandByComponent: Record<string, number> = {};
  const availableByComponent: Record<string, number> = {};

  for (const [compVarId, info] of demandMap.entries()) {
    const levels = db.inventoryLevels.filter(
      (l) =>
        l.variantId === compVarId &&
        (!options?.warehouseId || l.warehouseId === options.warehouseId),
    );
    const totalPhysicalAvailable = levels.reduce((sum, l) => {
      const expiredStillActive = (db.reservations ?? [])
        .filter(
          (r) =>
            r.status === "ACTIVE" &&
            r.variantId === l.variantId &&
            r.warehouseId === l.warehouseId &&
            Date.parse(r.expiresAt) <= nowMs,
        )
        .reduce((s, r) => s + r.quantity, 0);
      return sum + Math.max(0, l.available + Math.min(l.reserved, expiredStillActive));
    }, 0);

    demandByComponent[compVarId] = info.required;
    availableByComponent[compVarId] = totalPhysicalAvailable;

    if (info.required > totalPhysicalAvailable) {
      return {
        valid: false,
        error:
          totalPhysicalAvailable <= 0
            ? `El alimento '${info.title}' (${info.sku}) se encuentra temporalmente agotado.`
            : `Existencias compartidas insuficientes para '${info.sku}': tu combinación de presentaciones requiere ${info.required} unidades físicas, pero solo quedan ${totalPhysicalAvailable} disponibles.`,
        demandByComponent,
        availableByComponent,
      };
    }
  }

  return {
    valid: true,
    demandByComponent,
    availableByComponent,
  };
}

/**
 * Maps internal EnterpriseProduct (COP) into the normalized StorefrontProduct shape
 * so all existing Storefront components, CartProvider, and JSON-LD work seamlessly.
 */
export function mapEnterpriseProductToStorefrontProduct(
  db: CommerceDatabaseState,
  ep: EnterpriseProduct,
): StorefrontProduct {
  const mappedVariants = ep.variants.map((v) => {
    const availableQty = ep.trackInventory
      ? getVariantAvailableStock(db, v.id)
      : 999;
    const effectivePrice = v.promotionalPrice ?? v.sellingPrice;
    const imgObj =
      ep.images.find((img) => img.url === v.imageUrl) ?? ep.images[0] ?? null;

    return {
      id: v.id,
      sku: v.sku,
      title: v.title,
      availableForSale:
        !isRetiredOrBlockedPresentation(ep, v) &&
        (availableQty > 0 || ep.allowBackorder),
      availableQuantity: availableQty,
      stockUnitLabel: v.stockUnitLabel ?? "unidad",
      unitsPerPack: v.unitsPerPack ?? 1,
      price: { amount: String(effectivePrice), currencyCode: "COP" },
      compareAtPrice: v.compareAtPrice
        ? { amount: String(v.compareAtPrice), currencyCode: "COP" }
        : null,
      selectedOptions: v.selectedOptions,
      image: imgObj,
    };
  });

  const prices = mappedVariants.map((v) => Number(v.price.amount));
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 0;
  const primaryAvailableStock = mappedVariants[0]?.availableQuantity ?? 0;

  const productReviewSummary = getPublishedReviewsAndSummary(db, {
    productId: ep.id,
    productHandle: ep.handle,
  });
  const reviewCount = productReviewSummary.totalCount;
  const reviewRating = productReviewSummary.averageRating;
  const verifiedReviewCount = productReviewSummary.verifiedCount;

  const isEcological = (ep.businessLine ?? "WATER_FILTERS") === "ECOLOGICAL_PRODUCTS";
  const hasVerifiedSupplier = Boolean(
    ep.supplierId && db.suppliers.some((s) => s.id === ep.supplierId && s.status === "ACTIVE"),
  );

  return {
    id: ep.id,
    reference: ep.reference,
    handle: ep.handle,
    title: ep.title,
    businessLine: ep.businessLine ?? "WATER_FILTERS",
    category: ep.category,
    productType: ep.category,
    description: ep.description,
    descriptionHtml: ep.descriptionHtml,
    vendor: ep.brand,
    tags: ep.tags,
    availableForSale: mappedVariants.some((v) => v.availableForSale),
    totalAvailableStock: primaryAvailableStock,
    cardConfig: ep.cardConfig ?? {
      backgroundColor: "#FFF8F0",
      imageScale: 1,
      imagePositionX: 50,
      imagePositionY: 50,
      objectFit: "contain",
    },
    sustainability: ep.sustainability,
    reviewSummary: {
      rating: reviewRating,
      count: reviewCount,
      verifiedCount: verifiedReviewCount,
    },
    mercadoLibreUrl: ep.mercadoLibreUrl ?? null,
    mercadoLibreEnabled: ep.mercadoLibreEnabled ?? Boolean(ep.mercadoLibreUrl),
    authenticityInfo: {
      manufacturerName:
        ep.manufacturerName?.trim() || "SAMBA PET S.A.S.",
      distributorName:
        ep.distributorName?.trim() || "SAMBA PET S.A.S.",
      referenceCode: ep.manufacturerReference?.trim() || ep.reference,
      hasVerifiedSupplier: hasVerifiedSupplier || Boolean(ep.reference),
      certificationStandard: ep.sustainability?.certificationStandard ?? null,
      technicalDocSummary:
        ep.technicalSpecs ??
        "Especificaciones técnicas verificadas en ficha de producto oficial Samba Pet.",
      compatibilityList: ep.compatibility ?? [],
    },
    featuredImage: ep.images[0] ?? null,
    images: ep.images,
    options: ep.options,
    variants: mappedVariants,
    priceRange: {
      minVariantPrice: { amount: String(minPrice), currencyCode: "COP" },
      maxVariantPrice: { amount: String(maxPrice), currencyCode: "COP" },
    },
    seo: { title: ep.seoTitle, description: ep.seoDescription },
    ingredients: ep.technicalSpecs,
    feedingGuide: ep.installationGuide,
    additionalInfo: ep.capacityInfo,
    updatedAt: ep.updatedAt,
  };
}

export const STOREFRONT_COLLECTIONS: StorefrontCollection[] = [
  {
    id: "col-alimento-seco",
    handle: "alimento-seco",
    title: "Alimento Seco",
    description:
      "Croquetas horneadas balanceadas con proteína cárnica bovina real y empaque Doypack de alta barrera para perros.",
    image: null,
    updatedAt: "2026-11-25T00:00:00.000Z",
  },
  {
    id: "col-snacks-y-galletas",
    handle: "snacks-y-galletas",
    title: "Snacks y Galletas",
    description:
      "Galletas de hígado horneadas en forma de estrella y premios naturales para el entrenamiento y bienestar diario de tu perro.",
    image: null,
    updatedAt: "2026-11-25T00:00:00.000Z",
  },
];

/**
 * Helper to record an immutable InventoryMovement inside an active transaction.
 */
function appendInventoryMovement(
  db: CommerceDatabaseState,
  input: {
    productId: string;
    variantId: string;
    sku: string;
    warehouseId: string;
    previousOnHand: number;
    newOnHand: number;
    previousAvailable: number;
    newAvailable: number;
    quantityDelta: number;
    unitCostSnapshot?: number;
    category: MovementCategory;
    reason: string;
    relatedDocumentId?: string | null;
    relatedDocumentRef?: string | null;
    userResponsible: string;
    correlationId?: string;
    transactionReference?: string;
  },
): InventoryMovement {
  const prod = db.products.find((p) => p.id === input.productId);
  const lvl = db.inventoryLevels.find(
    (l) => l.variantId === input.variantId && l.warehouseId === input.warehouseId,
  );
  const mov: InventoryMovement = {
    id: `mov-${crypto.randomUUID().slice(0, 8)}`,
    reference: nextSequenceRef(db, "MOV"),
    productId: input.productId,
    variantId: input.variantId,
    sku: input.sku,
    productTitle: prod?.title,
    businessLine: prod?.businessLine ?? "WATER_FILTERS",
    warehouseId: input.warehouseId,
    previousOnHand: input.previousOnHand,
    newOnHand: input.newOnHand,
    previousAvailable: input.previousAvailable,
    newAvailable: input.newAvailable,
    quantityDelta: input.quantityDelta,
    unitCostSnapshot: input.unitCostSnapshot ?? lvl?.unitCost,
    category: input.category,
    reason: input.reason,
    relatedDocumentId: input.relatedDocumentId ?? null,
    relatedDocumentRef: input.relatedDocumentRef ?? null,
    userResponsible: input.userResponsible,
    timestamp: new Date().toISOString(),
    correlationId: input.correlationId ?? `corr-${crypto.randomUUID().slice(0, 8)}`,
    transactionReference:
      input.transactionReference ?? `TX-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
  };
  db.inventoryMovements.unshift(mov);
  return mov;
}

/**
 * 1. INVENTORY ADJUSTMENT & LEDGER OPERATION
 */
export async function adjustInventoryStock(input: {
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
  actorEmail?: string;
  actorRole?: UserRole;
  assignedWarehouseId?: string | null;
}) {
  if (!input.reason || input.reason.trim().length < 3) {
    throw new Error("El motivo del ajuste manual de inventario es obligatorio.");
  }
  if (input.assignedWarehouseId !== undefined) {
    assertWarehouseScope(
      {
        role: input.actorRole ?? "INVENTORY_MANAGER",
        assignedWarehouseId: input.assignedWarehouseId,
      },
      input.warehouseId,
    );
  }
  return commerceDb.withTransaction((db, outbox) => {
    let level = db.inventoryLevels.find(
      (l) => l.variantId === input.variantId && l.warehouseId === input.warehouseId,
    );
    if (!level) {
      const prodForLevel = db.products.find((p) =>
        p.variants.some((v) => v.id === input.variantId),
      );
      const varForLevel = prodForLevel?.variants.find((v) => v.id === input.variantId);
      const whExists = db.warehouses.some((w) => w.id === input.warehouseId);
      if (!prodForLevel || !varForLevel || !whExists) {
        throw new Error(
          `No existe registro de inventario para la variante ${input.variantId} en la bodega ${input.warehouseId}.`,
        );
      }
      level = {
        id: `inv-${crypto.randomUUID().slice(0, 8)}`,
        variantId: varForLevel.id,
        productId: prodForLevel.id,
        sku: varForLevel.sku,
        warehouseId: input.warehouseId,
        locationCode: "A-01-01",
        onHand: 0,
        available: 0,
        committed: 0,
        unavailable: 0,
        reserved: 0,
        damaged: 0,
        qualityControl: 0,
        safetyStock: 0,
        incoming: 0,
        reorderPoint: 10,
        reorderQuantity: 25,
        unitCost: varForLevel.purchaseCost,
        updatedAt: new Date().toISOString(),
      };
      db.inventoryLevels.push(level);
    }

    const product = db.products.find((p) => p.id === level.productId);
    const allowBackorder = product?.allowBackorder ?? false;

    const prevOnHand = level.onHand;
    const prevAvailable = level.available;
    let category: MovementCategory = "MANUAL_ADJUSTMENT";
    let delta = 0;

    switch (input.operation) {
      case "ADD_AVAILABLE":
        if (input.quantity <= 0) throw new Error("La cantidad a incrementar debe ser mayor a 0.");
        level.available += input.quantity;
        delta = input.quantity;
        category = "MANUAL_ADJUSTMENT";
        break;

      case "SUBTRACT_AVAILABLE":
        if (input.quantity <= 0) throw new Error("La cantidad a descontar debe ser mayor a 0.");
        level.available -= input.quantity;
        delta = -input.quantity;
        category = "MANUAL_ADJUSTMENT";
        break;

      case "SET_AVAILABLE":
        delta = input.quantity - level.available;
        level.available = input.quantity;
        category = "MANUAL_ADJUSTMENT";
        break;

      case "CYCLE_COUNT":
        delta = input.quantity - level.onHand;
        level.available += delta;
        category = "CYCLE_COUNT_RECONCILIATION";
        break;

      case "MARK_DAMAGED":
        if (input.quantity <= 0 || input.quantity > level.available) {
          throw new Error("Cantidad inválida para clasificar como avería/dañado.");
        }
        level.available -= input.quantity;
        level.damaged += input.quantity;
        delta = -input.quantity;
        category = "DAMAGE_CLASSIFICATION";
        break;

      case "MOVE_TO_QC":
        if (input.quantity <= 0 || input.quantity > level.available) {
          throw new Error("Cantidad inválida para enviar a Control de Calidad.");
        }
        level.available -= input.quantity;
        level.qualityControl += input.quantity;
        delta = -input.quantity;
        category = "QUALITY_CONTROL_HOLD";
        break;

      case "RELEASE_FROM_QC":
        if (input.quantity <= 0 || input.quantity > level.qualityControl) {
          throw new Error("Cantidad inválida para liberar de Control de Calidad.");
        }
        level.qualityControl -= input.quantity;
        level.available += input.quantity;
        delta = input.quantity;
        category = "QUALITY_CONTROL_RELEASE";
        break;

      case "SET_SAFETY_STOCK": {
        if (input.quantity < 0) throw new Error("El stock de seguridad no puede ser negativo.");
        const diffSafety = input.quantity - level.safetyStock;
        if (level.available - diffSafety < 0 && !allowBackorder) {
          throw new Error("No hay suficiente stock disponible para cubrir ese nivel de stock de seguridad.");
        }
        level.available -= diffSafety;
        level.safetyStock = input.quantity;
        delta = -diffSafety;
        category = "SAFETY_STOCK_ALLOCATION";
        break;
      }

      case "RETURN_RESTOCK":
        if (input.quantity <= 0) {
          throw new Error("La cantidad devuelta debe ser mayor a 0.");
        }
        level.available += input.quantity;
        delta = input.quantity;
        category = "RETURN_RESTOCK";
        break;

      case "RETURN_DAMAGED":
        if (input.quantity <= 0) {
          throw new Error("La cantidad devuelta averiada debe ser mayor a 0.");
        }
        level.damaged += input.quantity;
        delta = 0;
        category = "RETURN_DAMAGED";
        break;
    }

    recomputeAndValidateInventoryLevel(level, allowBackorder);

    const movement = appendInventoryMovement(db, {
      productId: level.productId,
      variantId: level.variantId,
      sku: level.sku,
      warehouseId: level.warehouseId,
      previousOnHand: prevOnHand,
      newOnHand: level.onHand,
      previousAvailable: prevAvailable,
      newAvailable: level.available,
      quantityDelta: delta,
      category,
      reason: input.reason || "Ajuste operativo de inventario",
      relatedDocumentRef: input.relatedDocumentRef?.trim() || null,
      userResponsible: input.actorEmail ?? "admin@quavite.co",
    });

    outbox.emit("inventory.updated", {
      sku: level.sku,
      variantId: level.variantId,
      warehouseId: level.warehouseId,
      onHand: level.onHand,
      available: level.available,
      movementRef: movement.reference,
    });

    if (level.available === 0) {
      outbox.emit("inventory.out_of_stock", {
        sku: level.sku,
        warehouseId: level.warehouseId,
      });
      outbox.notify({
        idempotencyKey: `oos-${level.sku}-${level.warehouseId}-${Date.now()}`,
        recipient: "inventario@sambapet.co",
        eventTrigger: "inventory.out_of_stock",
        title: `Agotado (${level.sku}) en ${level.warehouseId}`,
        body: `El SKU ${level.sku} ha quedado con 0 unidades disponibles para la venta.`,
      });
    } else if (level.available <= level.reorderPoint) {
      outbox.emit("inventory.low_stock", {
        sku: level.sku,
        warehouseId: level.warehouseId,
        available: level.available,
        reorderPoint: level.reorderPoint,
      });
      outbox.notify({
        idempotencyKey: `low-${level.sku}-${level.warehouseId}-${level.available}`,
        recipient: "inventario@sambapet.co",
        eventTrigger: "inventory.low_stock",
        title: `Alerta de Stock Bajo: ${level.sku}`,
        body: `Quedan ${level.available} unidades disponibles (Punto de reorden: ${level.reorderPoint}).`,
      });
    }

    outbox.audit({
      actorEmail: input.actorEmail ?? "admin@sambapet.co",
      actorRole: "INVENTORY_MANAGER",
      action: `INVENTORY_${input.operation}`,
      entityType: "InventoryLevel",
      entityId: level.id,
      summary: `${movement.reference}: SKU ${level.sku} en ${level.warehouseId} ajustado (${prevAvailable} -> ${level.available} disp, ${prevOnHand} -> ${level.onHand} en mano). Motivo: ${input.reason}`,
    });

    return { level, movement };
  });
}

/**
 * 2. WAREHOUSE TRANSFERS (CREATE, DISPATCH, RECEIVE WITH PARTIAL/DAMAGED SUPPORT)
 */
export async function createAndDispatchTransfer(input: {
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  variantId: string;
  quantity: number;
  notes?: string;
  actorEmail?: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    if (input.sourceWarehouseId === input.destinationWarehouseId) {
      throw new Error("La bodega de origen y destino deben ser diferentes.");
    }
    if (input.quantity <= 0) {
      throw new Error("La cantidad a transferir debe ser mayor a cero.");
    }

    const sourceLevel = db.inventoryLevels.find(
      (l) => l.variantId === input.variantId && l.warehouseId === input.sourceWarehouseId,
    );
    if (!sourceLevel || sourceLevel.available < input.quantity) {
      throw new Error("Stock disponible insuficiente en la bodega de origen para realizar la transferencia.");
    }

    let destLevel = db.inventoryLevels.find(
      (l) => l.variantId === input.variantId && l.warehouseId === input.destinationWarehouseId,
    );
    if (!destLevel) {
      destLevel = {
        id: `inv-${crypto.randomUUID().slice(0, 8)}`,
        variantId: sourceLevel.variantId,
        productId: sourceLevel.productId,
        sku: sourceLevel.sku,
        warehouseId: input.destinationWarehouseId,
        locationCode: "A-01-01",
        onHand: 0,
        available: 0,
        committed: 0,
        unavailable: 0,
        reserved: 0,
        damaged: 0,
        qualityControl: 0,
        safetyStock: 0,
        incoming: 0,
        reorderPoint: 10,
        reorderQuantity: 25,
        unitCost: sourceLevel.unitCost,
        updatedAt: new Date().toISOString(),
      };
      db.inventoryLevels.push(destLevel);
    }

    const product = db.products.find((p) => p.id === sourceLevel.productId);
    const variant = product?.variants.find((v) => v.id === input.variantId);

    const prevSourceOnHand = sourceLevel.onHand;
    const prevSourceAvail = sourceLevel.available;
    sourceLevel.available -= input.quantity;
    recomputeAndValidateInventoryLevel(sourceLevel);

    destLevel.incoming += input.quantity;
    recomputeAndValidateInventoryLevel(destLevel);

    const ref = nextSequenceRef(db, "TRF");
    const transfer: StockTransfer = {
      id: `trf-${crypto.randomUUID().slice(0, 8)}`,
      reference: ref,
      sourceWarehouseId: input.sourceWarehouseId,
      destinationWarehouseId: input.destinationWarehouseId,
      status: "in_transit",
      notes: input.notes ?? null,
      createdBy: input.actorEmail ?? "inventario@quavite.co",
      approvedBy: input.actorEmail ?? "admin@quavite.co",
      lines: [
        {
          id: `trfl-${crypto.randomUUID().slice(0, 6)}`,
          variantId: input.variantId,
          sku: sourceLevel.sku,
          productTitle: product?.title ?? sourceLevel.sku,
          variantTitle: variant?.title ?? "Estándar",
          quantityRequested: input.quantity,
          quantityShipped: input.quantity,
          quantityReceived: 0,
          quantityDamaged: 0,
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.stockTransfers.unshift(transfer);

    appendInventoryMovement(db, {
      productId: sourceLevel.productId,
      variantId: sourceLevel.variantId,
      sku: sourceLevel.sku,
      warehouseId: input.sourceWarehouseId,
      previousOnHand: prevSourceOnHand,
      newOnHand: sourceLevel.onHand,
      previousAvailable: prevSourceAvail,
      newAvailable: sourceLevel.available,
      quantityDelta: -input.quantity,
      category: "TRANSFER_OUT",
      reason: `Salida por transferencia entre bodegas ${ref} hacia ${input.destinationWarehouseId}`,
      relatedDocumentId: transfer.id,
      relatedDocumentRef: ref,
      userResponsible: input.actorEmail ?? "inventario@quavite.co",
    });

    outbox.emit("inventory.updated", { transferRef: ref, status: "in_transit" });
    outbox.audit({
      actorEmail: input.actorEmail ?? "inventario@quavite.co",
      actorRole: "INVENTORY_MANAGER",
      action: "TRANSFER_DISPATCHED",
      entityType: "StockTransfer",
      entityId: transfer.id,
      summary: `Transferencia ${ref} despachada (${input.quantity}x ${sourceLevel.sku}) desde ${input.sourceWarehouseId} hacia ${input.destinationWarehouseId}.`,
    });
    return transfer;
  });
}

export async function receiveStockTransfer(input: {
  transferId: string;
  quantityGood: number;
  quantityDamaged?: number;
  actorEmail?: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const transfer = db.stockTransfers.find((t) => t.id === input.transferId);
    if (!transfer) throw new Error("Transferencia no encontrada.");
    if (transfer.status === "received" || transfer.status === "cancelled") {
      throw new Error(`La transferencia ${transfer.reference} ya fue procesada.`);
    }

    const line = transfer.lines[0];
    if (!line) throw new Error("Línea de transferencia vacía.");

    const dmg = input.quantityDamaged ?? 0;
    const totalReceivingNow = input.quantityGood + dmg;
    const remaining = line.quantityShipped - line.quantityReceived - line.quantityDamaged;

    if (totalReceivingNow <= 0 || totalReceivingNow > remaining) {
      throw new Error(`Cantidad a recibir inválida. Pendiente por recibir: ${remaining} unidades.`);
    }

    const destLevel = db.inventoryLevels.find(
      (l) => l.variantId === line.variantId && l.warehouseId === transfer.destinationWarehouseId,
    );
    if (!destLevel) throw new Error("Nivel de inventario destino no encontrado.");

    const prevOnHand = destLevel.onHand;
    const prevAvail = destLevel.available;

    destLevel.incoming = Math.max(0, destLevel.incoming - totalReceivingNow);
    destLevel.available += input.quantityGood;
    destLevel.damaged += dmg;
    recomputeAndValidateInventoryLevel(destLevel);

    line.quantityReceived += input.quantityGood;
    line.quantityDamaged += dmg;

    const fullyProcessed =
      line.quantityReceived + line.quantityDamaged >= line.quantityShipped;
    transfer.status = fullyProcessed ? "received" : "partially_received";
    transfer.updatedAt = new Date().toISOString();

    appendInventoryMovement(db, {
      productId: destLevel.productId,
      variantId: destLevel.variantId,
      sku: destLevel.sku,
      warehouseId: transfer.destinationWarehouseId,
      previousOnHand: prevOnHand,
      newOnHand: destLevel.onHand,
      previousAvailable: prevAvail,
      newAvailable: destLevel.available,
      quantityDelta: totalReceivingNow,
      category: "TRANSFER_IN",
      reason: `Recepción transferencia ${transfer.reference} (${input.quantityGood} conformes, ${dmg} averiadas)`,
      relatedDocumentId: transfer.id,
      relatedDocumentRef: transfer.reference,
      userResponsible: input.actorEmail ?? "bodega@quavite.co",
    });

    outbox.emit("inventory.updated", {
      transferRef: transfer.reference,
      status: transfer.status,
    });

    return transfer;
  });
}

/**
 * 3. PURCHASE ORDERS (CREATE & RECEIVE STOCK INTO WAREHOUSE)
 */
export async function createPurchaseOrder(input: {
  supplierId: string;
  warehouseId: string;
  variantId: string;
  quantityOrdered: number;
  unitCost: number;
  expectedDeliveryDate: string;
  notes?: string;
  actorEmail?: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    if (input.quantityOrdered <= 0) throw new Error("La cantidad a ordenar debe ser mayor a 0.");

    const supplier = db.suppliers.find((s) => s.id === input.supplierId);
    if (!supplier) throw new Error("Proveedor no encontrado.");

    const product = db.products.find((p) => p.variants.some((v) => v.id === input.variantId));
    const variant = product?.variants.find((v) => v.id === input.variantId);
    if (!product || !variant) throw new Error("Variante no encontrada.");

    const ref = nextSequenceRef(db, "PO");
    const subtotal = input.quantityOrdered * input.unitCost;
    const taxTotal = Math.round(subtotal * 0.19);
    const total = subtotal + taxTotal;

    const po: PurchaseOrder = {
      id: `po-${crypto.randomUUID().slice(0, 8)}`,
      reference: ref,
      supplierId: supplier.id,
      warehouseId: input.warehouseId,
      status: "ordered",
      currency: "COP",
      subtotal,
      taxTotal,
      additionalCosts: 0,
      total,
      expectedDeliveryDate: input.expectedDeliveryDate,
      notes: input.notes ?? null,
      approvedBy: input.actorEmail ?? "admin@quavite.co",
      lines: [
        {
          id: `pol-${crypto.randomUUID().slice(0, 6)}`,
          variantId: variant.id,
          sku: variant.sku,
          supplierSku: variant.supplierSku ?? variant.sku,
          productTitle: product.title,
          variantTitle: variant.title,
          quantityOrdered: input.quantityOrdered,
          quantityReceived: 0,
          quantityDamaged: 0,
          unitCost: input.unitCost,
          taxRatePercent: 19,
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.purchaseOrders.unshift(po);

    // Track incoming quantity on the target warehouse level (does NOT affect onHand yet)
    let level = db.inventoryLevels.find(
      (l) => l.variantId === variant.id && l.warehouseId === input.warehouseId,
    );
    if (!level) {
      level = {
        id: `inv-${crypto.randomUUID().slice(0, 8)}`,
        variantId: variant.id,
        productId: product.id,
        sku: variant.sku,
        warehouseId: input.warehouseId,
        locationCode: "A-01-01",
        onHand: 0,
        available: 0,
        committed: 0,
        unavailable: 0,
        reserved: 0,
        damaged: 0,
        qualityControl: 0,
        safetyStock: 0,
        incoming: 0,
        reorderPoint: 10,
        reorderQuantity: 25,
        unitCost: input.unitCost > 0 ? input.unitCost : variant.purchaseCost,
        updatedAt: new Date().toISOString(),
      };
      db.inventoryLevels.push(level);
    }
    level.incoming += input.quantityOrdered;
    recomputeAndValidateInventoryLevel(level);

    outbox.audit({
      actorEmail: input.actorEmail ?? "admin@quavite.co",
      actorRole: "INVENTORY_MANAGER",
      action: "PURCHASE_ORDER_CREATED",
      entityType: "PurchaseOrder",
      entityId: po.id,
      summary: `Orden de compra ${ref} emitida a ${supplier.companyName} por ${input.quantityOrdered} uds de ${variant.sku}.`,
    });

    return po;
  });
}

export async function receivePurchaseOrderStock(input: {
  purchaseOrderId: string;
  quantityGood: number;
  quantityDamaged?: number;
  actorEmail?: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const po = db.purchaseOrders.find((p) => p.id === input.purchaseOrderId);
    if (!po) throw new Error("Orden de compra no encontrada.");
    if (po.status === "received" || po.status === "cancelled") {
      throw new Error(`La orden de compra ${po.reference} ya fue cerrada.`);
    }

    const line = po.lines[0];
    if (!line) throw new Error("La orden de compra no contiene líneas.");

    const dmg = input.quantityDamaged ?? 0;
    const totalBatch = input.quantityGood + dmg;
    const pending = line.quantityOrdered - line.quantityReceived - line.quantityDamaged;

    if (totalBatch <= 0 || totalBatch > pending) {
      throw new Error(`Cantidad a recibir inválida. Pendiente: ${pending} unidades.`);
    }

    let level = db.inventoryLevels.find(
      (l) => l.variantId === line.variantId && l.warehouseId === po.warehouseId,
    );
    if (!level) {
      const prodForPo = db.products.find((p) =>
        p.variants.some((v) => v.id === line.variantId),
      );
      const varForPo = prodForPo?.variants.find((v) => v.id === line.variantId);
      if (!prodForPo || !varForPo) {
        throw new Error("Nivel de inventario en bodega destino no encontrado.");
      }
      level = {
        id: `inv-${crypto.randomUUID().slice(0, 8)}`,
        variantId: varForPo.id,
        productId: prodForPo.id,
        sku: varForPo.sku,
        warehouseId: po.warehouseId,
        locationCode: "A-01-01",
        onHand: 0,
        available: 0,
        committed: 0,
        unavailable: 0,
        reserved: 0,
        damaged: 0,
        qualityControl: 0,
        safetyStock: 0,
        incoming: line.quantityOrdered,
        reorderPoint: 10,
        reorderQuantity: 25,
        unitCost: line.unitCost > 0 ? line.unitCost : varForPo.purchaseCost,
        updatedAt: new Date().toISOString(),
      };
      db.inventoryLevels.push(level);
    }

    const prevOnHand = level.onHand;
    const prevAvail = level.available;

    // Weighted Average Cost (Costo Promedio Ponderado — WAC) calculation on stock receipt
    const existingQty = Math.max(0, prevOnHand);
    const existingCost = level.unitCost > 0 ? level.unitCost : line.unitCost;
    const newWacCost =
      input.quantityGood > 0 && existingQty + input.quantityGood > 0
        ? Math.round(
            (existingQty * existingCost + input.quantityGood * line.unitCost) /
              (existingQty + input.quantityGood),
          )
        : line.unitCost;

    level.incoming = Math.max(0, level.incoming - totalBatch);
    level.available += input.quantityGood;
    level.damaged += dmg;
    level.unitCost = newWacCost;
    recomputeAndValidateInventoryLevel(level);

    // Sync weighted average cost onto the variant
    const product = db.products.find((p) => p.id === level.productId);
    const variant = product?.variants.find((v) => v.id === level.variantId);
    if (variant && newWacCost > 0) {
      variant.purchaseCost = newWacCost;
      variant.costIncomplete = false;
      variant.profitMarginPercent =
        variant.sellingPrice > 0
          ? Number(
              (((variant.sellingPrice - variant.purchaseCost) / variant.sellingPrice) * 100).toFixed(2),
            )
          : 0;
    }

    line.quantityReceived += input.quantityGood;
    line.quantityDamaged += dmg;

    const complete =
      line.quantityReceived + line.quantityDamaged >= line.quantityOrdered;
    po.status = complete ? "received" : "partially_received";
    po.updatedAt = new Date().toISOString();

    const mov = appendInventoryMovement(db, {
      productId: level.productId,
      variantId: level.variantId,
      sku: level.sku,
      warehouseId: po.warehouseId,
      previousOnHand: prevOnHand,
      newOnHand: level.onHand,
      previousAvailable: prevAvail,
      newAvailable: level.available,
      quantityDelta: totalBatch,
      category: "PURCHASE_RECEIPT",
      reason: `Recepción de Orden de Compra ${po.reference} (${input.quantityGood} disponibles, ${dmg} dañadas)`,
      relatedDocumentId: po.id,
      relatedDocumentRef: po.reference,
      userResponsible: input.actorEmail ?? "bodega@quavite.co",
    });

    outbox.emit("purchase_order.received", {
      poReference: po.reference,
      sku: level.sku,
      quantityGood: input.quantityGood,
      quantityDamaged: dmg,
      movementRef: mov.reference,
    });
    outbox.emit("inventory.updated", {
      sku: level.sku,
      warehouseId: po.warehouseId,
      available: level.available,
      onHand: level.onHand,
    });

    return { purchaseOrder: po, movement: mov, level };
  });
}

/**
 * Security Helpers: Server-side HTML escaping, XSS sanitization & Image upload validation (OWASP ASVS)
 */
export function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeStorefrontHtml(rawHtml: string): string {
  return rawHtml
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<(object|embed|form|meta|link|style|base)[\s\S]*?>/gi, "")
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:javascript|vbscript|data:text\/html)\s*:/gi, "blocked:");
}

/**
 * Neutralizes spreadsheet formula injection (CSV Injection — SEC-06C) by prefixing
 * an apostrophe (`'`) whenever a cell value starts with `=`, `+`, `-`, `@`, `\t`, or `\r`.
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? "");
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function validateSafeImageUrlOrDataUri(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^(javascript|vbscript|data:text\/html|file):/i.test(trimmed)) {
    throw new Error("URL de imagen bloqueada por política de seguridad.");
  }
  if (trimmed.startsWith("data:")) {
    const match = trimmed.match(
      /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,([a-zA-Z0-9+/=\s]+)$/i,
    );
    if (!match) {
      throw new Error("Formato de imagen no permitido. Usa PNG, JPEG, WEBP, GIF o SVG.");
    }
    if (trimmed.length > 3_500_000) {
      throw new Error("El archivo de imagen excede el tamaño máximo permitido (2.5 MB).");
    }
    // FINDING-05: Inspect decoded SVG data URIs and block any embedded scripts, event handlers, or foreignObject
    if (match[1]?.toLowerCase() === "svg+xml" && match[2]) {
      const decodedSvg = Buffer.from(match[2], "base64").toString("utf8");
      if (
        /<\s*(script|foreignObject|iframe|object|embed)\b/i.test(decodedSvg) ||
        /\son\w+\s*=/i.test(decodedSvg) ||
        /(?:javascript|vbscript|data:text\/html)\s*:/i.test(decodedSvg)
      ) {
        throw new Error(
          "Imagen SVG bloqueada por política de seguridad (FINDING-05): no se permiten scripts ni manejadores de eventos dentro de archivos SVG.",
        );
      }
    }
    return trimmed;
  }
  if (trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  throw new Error("Ruta de imagen inválida. Usa una ruta local (/images/...) o URL HTTPS.");
}

/**
 * Validates that an optional external Mercado Libre URL uses HTTPS and points exclusively
 * to an official Mercado Libre domain (`mercadolibre.com.co` / `mercadolibre.com`),
 * preventing malicious open redirects or javascript: URI injection.
 */
export function validateSafeMercadoLibreUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.length > 1024) {
    throw new Error("La URL de Mercado Libre excede la longitud máxima permitida.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Formato de URL de Mercado Libre inválido.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("La URL de Mercado Libre debe utilizar HTTPS seguro (https://).");
  }
  const host = parsed.hostname.toLowerCase();
  const isOfficialMlHost =
    host === "mercadolibre.com.co" ||
    host === "www.mercadolibre.com.co" ||
    host === "articulo.mercadolibre.com.co" ||
    host === "producto.mercadolibre.com.co" ||
    host === "mercadolibre.com" ||
    host === "www.mercadolibre.com";
  if (!isOfficialMlHost) {
    throw new Error(
      `Dominio no permitido (${host}): solo se aceptan enlaces oficiales de mercadolibre.com.co.`,
    );
  }
  return parsed.toString();
}

/**
 * 4. PRODUCT & VARIANT MANAGEMENT (WITH UNIQUE SKU ENFORCEMENT)
 */
export async function createCatalogProduct(input: {
  prefix?: "FIL" | "CAR" | "KIT" | "ECO";
  businessLine?: BusinessLine;
  title: string;
  handle?: string;
  description: string;
  category: string;
  subcategory?: string;
  presentationTitle?: string;
  stockUnitLabel?: string;
  unitsPerPack?: number;
  baseStockVariantId?: string | null;
  status?: "ACTIVE" | "DRAFT" | "ARCHIVED";
  sku: string;
  barcode?: string;
  purchaseCost: number;
  costIncomplete?: boolean;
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
  actorEmail?: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const cleanSku = input.sku.trim().toUpperCase();
    if (!cleanSku) throw new Error("El SKU es obligatorio.");

    if (input.sellingPrice <= 0) {
      throw new Error("El precio de venta debe ser mayor a $0 COP.");
    }
    if (input.purchaseCost < 0) {
      throw new Error("El costo de compra no puede ser negativo.");
    }
    if (input.initialStock < 0) {
      throw new Error("El stock inicial no puede ser negativo.");
    }

    // Prevent duplicate SKUs across the entire catalog
    const skuExists = db.products.some((p) =>
      p.variants.some((v) => v.sku.toUpperCase() === cleanSku),
    );
    if (skuExists) {
      throw new Error(`El SKU '${cleanSku}' ya está asignado a otro producto o variante.`);
    }

    const businessLine: BusinessLine =
      input.businessLine ??
      (input.prefix === "ECO" ? "ECOLOGICAL_PRODUCTS" : "WATER_FILTERS");
    const prefix =
      input.prefix ?? (businessLine === "ECOLOGICAL_PRODUCTS" ? "ECO" : "FIL");
    const reference = nextCatalogRef(db, prefix);
    const handle =
      (input.handle ?? input.title)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || reference.toLowerCase();

    if (db.products.some((p) => p.handle === handle)) {
      throw new Error(`Ya existe un producto con el identificador URL (slug) '${handle}'.`);
    }

    const productId = `prod-${crypto.randomUUID().slice(0, 8)}`;
    const variantId = `var-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const presentationTitle = input.presentationTitle?.trim() || "Presentación Estándar";
    const defaultImg =
      input.images?.[0]?.url ||
      input.imageUrl ||
      (businessLine === "ECOLOGICAL_PRODUCTS"
        ? "/images/products/eco-vasos-bagazo.svg"
        : "/images/products/quavite-chrome-1.webp");

    const margin =
      input.sellingPrice > 0
        ? Number(
            (((input.sellingPrice - input.purchaseCost) / input.sellingPrice) * 100).toFixed(2),
          )
        : 0;

    const variant: EnterpriseVariant = {
      id: variantId,
      productId,
      sku: cleanSku,
      barcode: input.barcode ?? null,
      supplierSku: cleanSku,
      title: presentationTitle,
      selectedOptions: [{ name: "Presentación", value: presentationTitle }],
      purchaseCost: input.purchaseCost,
      costIncomplete: Boolean(input.costIncomplete) || input.purchaseCost === 0,
      sellingPrice: input.sellingPrice,
      compareAtPrice: input.compareAtPrice ?? null,
      promotionalPrice: null,
      profitMarginPercent: margin,
      currencyCode: "COP",
      weightGrams: 500,
      dimensionsCm: { length: 14, width: 9, height: 16 },
      requiresShipping: true,
      availableForSale: true,
      imageUrl: defaultImg,
      stockUnitLabel: input.stockUnitLabel?.trim() || "unidad",
      unitsPerPack: Math.max(1, input.unitsPerPack ?? 1),
      baseStockVariantId: input.baseStockVariantId ?? null,
    };

    const additionalPackVariants: EnterpriseVariant[] = (input.packVariants ?? []).map((pv) => {
      const pvSku = pv.sku.trim().toUpperCase();
      if (!pvSku || pvSku === cleanSku) {
        throw new Error("Cada pack adicional debe tener un SKU único.");
      }
      if (
        db.products.some((p) => p.variants.some((v) => v.sku.toUpperCase() === pvSku))
      ) {
        throw new Error(`El SKU de pack '${pvSku}' ya existe en el catálogo.`);
      }
      const pvMargin =
        pv.sellingPrice > 0
          ? Number((((pv.sellingPrice - pv.purchaseCost) / pv.sellingPrice) * 100).toFixed(2))
          : 0;
      return {
        id: `var-${crypto.randomUUID().slice(0, 8)}`,
        productId,
        sku: pvSku,
        barcode: null,
        supplierSku: pvSku,
        title: pv.title.trim(),
        selectedOptions: [{ name: "Presentación", value: pv.title.trim() }],
        purchaseCost: pv.purchaseCost,
        costIncomplete: pv.purchaseCost <= 0,
        sellingPrice: pv.sellingPrice,
        compareAtPrice: pv.compareAtPrice ?? null,
        promotionalPrice: null,
        profitMarginPercent: pvMargin,
        currencyCode: "COP",
        weightGrams: 500 * Math.max(1, pv.unitsPerPack),
        dimensionsCm: { length: 24, width: 18, height: 20 },
        requiresShipping: true,
        availableForSale: true,
        imageUrl: defaultImg,
        stockUnitLabel:
          pv.stockUnitLabel?.trim() || `pack x ${Math.max(1, pv.unitsPerPack)} unidades`,
        unitsPerPack: Math.max(1, pv.unitsPerPack),
        baseStockVariantId: variantId,
      };
    });

    const allVariants = [variant, ...additionalPackVariants];
    const normalizedImages =
      input.images && input.images.length > 0
        ? input.images
            .filter((img) => Boolean(img.url?.trim()))
            .map((img) => ({
              url: validateSafeImageUrlOrDataUri(img.url) ?? defaultImg,
              altText: escapeHtmlText(img.altText?.trim() || input.title.trim()),
              width: 800,
              height: 800,
            }))
        : [
            {
              url: validateSafeImageUrlOrDataUri(defaultImg) ?? "/images/products/quavite-chrome-1.webp",
              altText: escapeHtmlText(input.title.trim()),
              width: 800,
              height: 800,
            },
          ];

    const cleanTitle = escapeHtmlText(input.title.trim());
    const cleanDescription = input.description.trim();

    const newProduct: EnterpriseProduct = {
      id: productId,
      reference,
      handle,
      title: cleanTitle,
      description: cleanDescription,
      descriptionHtml: sanitizeStorefrontHtml(`<p>${escapeHtmlText(cleanDescription)}</p>`),
      seoTitle: cleanTitle,
      seoDescription: cleanDescription.slice(0, 155),
      brand: "Samba Pet",
      businessLine,
      category: input.category,
      subcategory: input.subcategory ?? "General",
      supplierId: db.suppliers[0]?.id ?? null,
      productType:
        allVariants.length > 1
          ? "VARIABLE"
          : prefix === "CAR"
            ? "REPLACEMENT_PART"
            : prefix === "KIT"
              ? "KIT"
              : "SIMPLE",
      status: input.status ?? "ACTIVE",
      manufacturerReference:
        input.manufacturerReference?.trim() || `SAMBA-${reference}`,
      manufacturerName: input.manufacturerName?.trim() || "SAMBA PET S.A.S.",
      distributorName: input.distributorName?.trim() || "SAMBA PET S.A.S.",
      taxRatePercent: 19,
      trackInventory: true,
      allowBackorder: false,
      tags: [
        "samba-pet",
        "perros",
        prefix.toLowerCase(),
      ],
      collections:
        businessLine === "ECOLOGICAL_PRODUCTS"
          ? ["accesorios-y-paseo"]
          : prefix === "CAR"
            ? ["alimento-seco"]
            : prefix === "KIT"
              ? ["cajas-mayoristas"]
              : ["snacks-horneados"],
      images: normalizedImages,
      videoUrls: [],
      options: [{ name: "Presentación", values: allVariants.map((v) => v.title) }],
      variants: allVariants,
      bundleComponents: [],
      cardConfig: {
        backgroundColor:
          input.cardConfig?.backgroundColor || "#FFF8F0",
        imageScale: input.cardConfig?.imageScale ?? 1,
        imagePositionX: input.cardConfig?.imagePositionX ?? 50,
        imagePositionY: input.cardConfig?.imagePositionY ?? 50,
        objectFit: input.cardConfig?.objectFit ?? "cover",
      },
      sustainability: input.sustainability
        ? {
            isCompostable: Boolean(input.sustainability.isCompostable),
            compostabilityType: input.sustainability.compostabilityType ?? null,
            certificationStandard:
              input.sustainability.certificationStandard?.trim() || null,
            materialBase: input.sustainability.materialBase?.trim() || null,
          }
        : undefined,
      technicalSpecs: input.technicalSpecs ?? null,
      installationGuide: input.installationGuide ?? null,
      capacityInfo: input.capacityInfo ?? null,
      warrantyInfo: "Garantía oficial SAMBA PET S.A.S.",
      compatibility: ["Catálogo Oficial Samba Pet"],
      documentationUrls: [],
      mercadoLibreUrl: validateSafeMercadoLibreUrl(input.mercadoLibreUrl),
      mercadoLibreEnabled:
        input.mercadoLibreEnabled ?? Boolean(input.mercadoLibreUrl?.trim()),
      createdAt: now,
      updatedAt: now,
    };

    db.products.push(newProduct);
    db.products = sortProductsWaterFilterFirst(db.products);

    // Initialize inventory levels across all active warehouses
    for (const wh of db.warehouses) {
      const initialQty =
        wh.id === input.initialWarehouseId ? Math.max(0, input.initialStock) : 0;
      const level: InventoryLevel = {
        id: `inv-${crypto.randomUUID().slice(0, 8)}`,
        variantId,
        productId,
        sku: cleanSku,
        warehouseId: wh.id,
        locationCode: wh.storageLocations[0] ?? "A-01-01",
        onHand: initialQty,
        available: initialQty,
        committed: 0,
        unavailable: 0,
        reserved: 0,
        damaged: 0,
        qualityControl: 0,
        safetyStock: 0,
        incoming: 0,
        reorderPoint: input.reorderPoint ?? 15,
        reorderQuantity: 40,
        unitCost: input.purchaseCost,
        updatedAt: now,
      };
      recomputeAndValidateInventoryLevel(level);
      db.inventoryLevels.push(level);

      if (initialQty > 0) {
        appendInventoryMovement(db, {
          productId,
          variantId,
          sku: cleanSku,
          warehouseId: wh.id,
          previousOnHand: 0,
          newOnHand: initialQty,
          previousAvailable: 0,
          newAvailable: initialQty,
          quantityDelta: initialQty,
          category: "INITIAL_STOCK",
          reason: `Creación de producto ${reference} (${cleanSku}) con stock inicial`,
          userResponsible: input.actorEmail ?? "admin@quavite.co",
        });
      }
    }

    outbox.emit("inventory.updated", { sku: cleanSku, productId });
    outbox.audit({
      actorEmail: input.actorEmail ?? "admin@quavite.co",
      actorRole: "ADMIN",
      action: "PRODUCT_CREATED",
      entityType: "Product",
      entityId: productId,
      summary: `Producto ${reference} (${input.title}) creado con SKU ${cleanSku} y precio $${input.sellingPrice.toLocaleString("es-CO")} COP.`,
    });

    return newProduct;
  });
}

/**
 * 5. DISCOUNT VALIDATION ENGINE (SINGLE AUTHORITATIVE SERVER PRICING RULE)
 */
export function evaluateDiscountCode(
  db: CommerceDatabaseState,
  code: string | null | undefined,
  subtotalCop: number,
  totalQuantity: number,
  isWholesaleCustomer = false,
  items?: Array<{
    variantId?: string;
    sku?: string;
    quantity: number;
    lineTotal?: number;
  }>,
  nowMs: number = Date.now(),
): {
  discount: Discount | null;
  discountAmountCop: number;
  eligibleSubtotalCop?: number;
  lineDiscountsByVariantId?: Record<string, number>;
  error: string | null;
} {
  if (!code || !code.trim()) {
    return { discount: null, discountAmountCop: 0, error: null };
  }

  const normalized = code.trim().toUpperCase();
  if (SAMBA_PET_CAMPAIGN_CODES.has(normalized)) {
    const cycleState = getSambaPetPromoCycleState(nowMs);
    if (!cycleState.isActive) {
      return {
        discount: null,
        discountAmountCop: 0,
        error: `El bono promocional '${normalized}' de Samba Pet se encuentra en su día de pausa del ciclo rotativo.`,
      };
    }
  }

  let disc = db.discounts.find((d) => d.code.toUpperCase() === normalized);
  if (!disc && SAMBA_PET_CAMPAIGN_CODES.has(normalized)) {
    const camp = SAMBA_PET_ROTATING_CAMPAIGNS.find((c) => c.code === normalized)!;
    disc = {
      id: `disc-${camp.code.toLowerCase()}`,
      code: camp.code,
      title: camp.title,
      description: camp.description,
      type: "PERCENTAGE",
      value: camp.discountPercent,
      minPurchaseAmountCop: 15000,
      minQuantity: 1,
      appliesToProductIds: [],
      appliesToCollections: [],
      excludeWholesale: true,
      customerEligibility: "ALL",
      allowStacking: false,
      usageLimit: null,
      usageCount: 0,
      startsAt: "2026-01-01T00:00:00.000Z",
      expiresAt: "2028-12-31T23:59:59.000Z",
      active: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
  }

  if (!disc || !disc.active) {
    return {
      discount: null,
      discountAmountCop: 0,
      error: `El código de descuento '${normalized}' no es válido o no está activo.`,
    };
  }

  const now = nowMs;
  if (Date.parse(disc.startsAt) > now) {
    return {
      discount: null,
      discountAmountCop: 0,
      error: `El código '${normalized}' aún no ha iniciado su vigencia.`,
    };
  }
  if (disc.expiresAt && Date.parse(disc.expiresAt) < now) {
    return {
      discount: null,
      discountAmountCop: 0,
      error: `El código '${normalized}' ha expirado.`,
    };
  }
  if (disc.usageLimit !== null && disc.usageCount >= disc.usageLimit) {
    return {
      discount: null,
      discountAmountCop: 0,
      error: `El código '${normalized}' ha alcanzado su límite máximo de usos.`,
    };
  }
  if (disc.excludeWholesale && isWholesaleCustomer) {
    return {
      discount: null,
      discountAmountCop: 0,
      error: `El bono '${normalized}' es exclusivo para compra minorista y no es acumulable con tarifas mayoristas (NIT / B2B).`,
    };
  }
  if (disc.customerEligibility === "WHOLESALE_ONLY" && !isWholesaleCustomer) {
    return {
      discount: null,
      discountAmountCop: 0,
      error: `El código '${normalized}' es exclusivo para clientes corporativos B2B / Distribuidores.`,
    };
  }

  // Evaluate SKU / Pack / Wholesale-Box eligibility when items or filters are configured
  const hasSkuFilter = Boolean(disc.eligibleSkus && disc.eligibleSkus.length > 0);
  const eligibleSkuSet = new Set(
    (disc.eligibleSkus ?? []).map((s) => s.trim().toUpperCase()),
  );
  let effectiveBaseCop = subtotalCop;
  let effectiveQty = totalQuantity;
  const lineDiscountsByVariantId: Record<string, number> = {};

  if (
    (hasSkuFilter || disc.excludePacksAndBundles || disc.excludeWholesale) &&
    items &&
    items.length > 0
  ) {
    effectiveBaseCop = 0;
    effectiveQty = 0;

    for (const line of items) {
      const qty = Math.max(0, Math.floor(line.quantity));
      if (qty <= 0) continue;

      let matchedProduct: EnterpriseProduct | undefined;
      let matchedVariant: EnterpriseVariant | undefined;

      for (const p of db.products) {
        const v = p.variants.find(
          (cand) =>
            (line.variantId && cand.id === line.variantId) ||
            (line.sku && cand.sku.toUpperCase() === line.sku.trim().toUpperCase()),
        );
        if (v) {
          matchedProduct = p;
          matchedVariant = v;
          break;
        }
      }

      if (!matchedVariant || !matchedProduct) continue;

      const isPackOrBundle =
        matchedProduct.bundleComponents.some(
          (b) => b.bundleVariantId === matchedVariant!.id,
        ) ||
        (matchedVariant.unitsPerPack ?? 1) > 1 ||
        /PACK|CAJA|PACA|FAM/i.test(matchedVariant.sku);

      const isWholesaleBox = isWholesaleBoxVariant({
        sku: matchedVariant.sku,
        title: matchedVariant.title,
        unitsPerPack: matchedVariant.unitsPerPack,
      });

      if ((disc.excludePacksAndBundles && isPackOrBundle) || (disc.excludeWholesale && isWholesaleBox)) {
        lineDiscountsByVariantId[matchedVariant.id] = 0;
        continue;
      }

      if (hasSkuFilter && !eligibleSkuSet.has(matchedVariant.sku.toUpperCase())) {
        lineDiscountsByVariantId[matchedVariant.id] = 0;
        continue;
      }

      const unitPrice = matchedVariant.promotionalPrice ?? matchedVariant.sellingPrice;
      const lineSub =
        typeof line.lineTotal === "number" && line.lineTotal >= 0
          ? line.lineTotal
          : unitPrice * qty;

      effectiveBaseCop += lineSub;
      effectiveQty += qty;

      if (disc.type === "PERCENTAGE" || disc.type === "WHOLESALE" || disc.type === "BUNDLE_PROMOTION") {
        lineDiscountsByVariantId[matchedVariant.id] =
          (lineDiscountsByVariantId[matchedVariant.id] ?? 0) +
          Math.round((lineSub * disc.value) / 100);
      }
    }

    if (effectiveBaseCop <= 0) {
      return {
        discount: null,
        discountAmountCop: 0,
        eligibleSubtotalCop: 0,
        lineDiscountsByVariantId,
        error: `El bono '${normalized}' aplica exclusivamente a las referencias individuales elegibles (${(disc.eligibleSkus ?? []).join(", ")}) y no es acumulable con packs ni tarifas mayoristas.`,
      };
    }
  }

  if (effectiveBaseCop < disc.minPurchaseAmountCop) {
    return {
      discount: null,
      discountAmountCop: 0,
      eligibleSubtotalCop: effectiveBaseCop,
      error: `El código '${normalized}' requiere una compra mínima elegible de $${disc.minPurchaseAmountCop.toLocaleString("es-CO")} COP.`,
    };
  }
  if (effectiveQty < disc.minQuantity) {
    return {
      discount: null,
      discountAmountCop: 0,
      eligibleSubtotalCop: effectiveBaseCop,
      error: `El código '${normalized}' requiere mínimo ${disc.minQuantity} unidades elegibles.`,
    };
  }

  let amount = 0;
  if (Object.keys(lineDiscountsByVariantId).length > 0 && disc.type === "PERCENTAGE") {
    amount = Object.values(lineDiscountsByVariantId).reduce((s, v) => s + v, 0);
  } else if (
    disc.type === "PERCENTAGE" ||
    disc.type === "WHOLESALE" ||
    disc.type === "BUNDLE_PROMOTION"
  ) {
    amount = Math.round((effectiveBaseCop * disc.value) / 100);
  } else if (disc.type === "FIXED_AMOUNT") {
    amount = Math.min(effectiveBaseCop, disc.value);
  }

  // Never allow negative order totals
  amount = Math.max(0, Math.min(effectiveBaseCop, amount));
  return {
    discount: disc,
    discountAmountCop: amount,
    eligibleSubtotalCop: effectiveBaseCop,
    lineDiscountsByVariantId,
    error: null,
  };
}

/**
 * 6. CHECKOUT, ATOMIC INVENTORY RESERVATION, ORDER CREATION & PAYMENT CONFIRMATION
 */
export class CheckoutIdempotencyConflictError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = "CheckoutIdempotencyConflictError";
  }
}

export function computeCheckoutPayloadHash(input: {
  items: Array<{ variantId: string; quantity: number }>;
  discountCode?: string | null;
  paymentProvider: string;
  codPaymentMode?: string | null;
  city?: string | null;
  department?: string | null;
  customerEmail?: string | null;
}): string {
  const merged = new Map<string, number>();
  for (const it of input.items) {
    if (!it.variantId || it.quantity <= 0) continue;
    merged.set(it.variantId.trim(), (merged.get(it.variantId.trim()) ?? 0) + Math.floor(it.quantity));
  }
  const normalizedLines = Array.from(merged.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([v, q]) => `${v}:${q}`)
    .join("|");
  const effectiveMode =
    input.codPaymentMode ??
    (input.paymentProvider === "CASH_ON_DELIVERY" ? "COD_FULL_ON_DELIVERY" : "FULL_PREPAID");
  const canonical = [
    "store:samba_pet",
    `lines:${normalizedLines}`,
    `disc:${(input.discountCode ?? "").trim().toUpperCase()}`,
    `prov:${input.paymentProvider.trim().toUpperCase()}`,
    `mode:${effectiveMode}`,
    `dest:${(input.city ?? "").trim().toLowerCase()}/${(input.department ?? "").trim().toLowerCase()}`,
    `email:${(input.customerEmail ?? "").trim().toLowerCase()}`,
  ].join(";");
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

export async function createCheckoutOrder(input: {
  customer: {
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
  };
  items: Array<{ variantId: string; quantity: number }>;
  discountCode?: string | null;
  carrierCode: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO";
  shippingCostCop: number;
  paymentProvider: "WOMPI" | "MERCADO_PAGO" | "MANUAL_TRANSFER" | "CASH_ON_DELIVERY";
  paymentMethodLabel: string;
  codPaymentMode?: CodPaymentMode;
  transferChannel?: TransferChannelCode | null;
  checkoutIdempotencyKey?: string | null;
  cartridgeReplenishmentReminderDays?: 90 | 180 | 365 | null;
  enforceActiveModalitiesOnly?: boolean;
  nowMs?: number;
  autoConfirmPayment?: boolean;
  idempotencyKey?: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    if (!input.items.length) {
      throw new Error("El carrito está vacío. Agrega al menos un producto para continuar.");
    }

    const effectiveNowMs = input.nowMs ?? Date.now();

    // Expire any stale reservations before checking idempotency or allocating stock
    expireStaleReservationsInternal(db, outbox, effectiveNowMs);

    const computedPayloadHash = computeCheckoutPayloadHash({
      items: input.items,
      discountCode: input.discountCode,
      paymentProvider: input.paymentProvider,
      codPaymentMode: input.codPaymentMode,
      city: input.customer.city,
      department: input.customer.department,
      customerEmail: input.customer.email,
    });

    // Checkout submission idempotency (Entrega 3.3 #4):
    // - Identical retry returns the exact same order.
    // - Same checkoutIdempotencyKey with different normalized payload/modality throws HTTP 409 conflict.
    const cleanCheckoutIdem = input.checkoutIdempotencyKey?.trim();
    if (cleanCheckoutIdem) {
      const existingByIdem = db.orders.find(
        (o) =>
          o.checkoutIdempotencyKey === cleanCheckoutIdem &&
          o.status !== "cancelled",
      );
      if (existingByIdem) {
        if (
          existingByIdem.checkoutPayloadHash &&
          existingByIdem.checkoutPayloadHash !== computedPayloadHash
        ) {
          throw new CheckoutIdempotencyConflictError(
            "CONFLICT_409: La clave de idempotencia de checkout ya fue utilizada con productos, cantidades o modalidad de pago diferentes.",
          );
        }
        return existingByIdem;
      }
    }

    // Validate shared component stock & retired presentation rules across all lines under transaction lock
    const sharedStockCheck = validateCartLinesSharedComponentStock(db, input.items, {
      nowMs: effectiveNowMs,
    });
    if (!sharedStockCheck.valid) {
      throw new Error(
        sharedStockCheck.error ??
          "Existencias insuficientes para completar la reserva de los alimentos seleccionados.",
      );
    }

    // Enforce active checkout modalities when called from storefront/server actions (COD_FULL_ON_DELIVERY is retired for new orders)
    const requestedCodMode: CodPaymentMode =
      input.codPaymentMode ??
      (input.paymentProvider === "CASH_ON_DELIVERY"
        ? "COD_FULL_ON_DELIVERY"
        : "FULL_PREPAID");
    if (
      (input.enforceActiveModalitiesOnly ||
        db.codSettings?.allowFullCodWithoutAdvance === false) &&
      requestedCodMode === "COD_FULL_ON_DELIVERY"
    ) {
      throw new Error(
        "Modalidad no disponible (COD_FULL_ON_DELIVERY): La opción 'Pago Contra Entrega Total al Recibir' está reservada exclusivamente para consultar pedidos históricos. Por favor elige una de las 4 modalidades vigentes (Wompi, Mercado Pago, Pagar con Nequi/Llave/DaviPlata/Bancolombia o Contra Entrega con Envío Prepagado).",
      );
    }

    // 1. Validate items, prices, and expand BOM bundles into physical component requirements
    const orderItems: OrderItem[] = [];
    const requiredComponentsByVariant = new Map<
      string,
      { variantId: string; sku: string; productId: string; quantity: number; orderItemId: string }
    >();

    let subtotal = 0;
    let totalUnits = 0;

    for (const line of input.items) {
      if (line.quantity <= 0) continue;
      const product = db.products.find((p) => p.variants.some((v) => v.id === line.variantId));
      const variant = product?.variants.find((v) => v.id === line.variantId);
      if (!product || !variant || product.status !== "ACTIVE" || !variant.availableForSale) {
        throw new Error(`Uno de los productos seleccionados ya no está disponible para la venta.`);
      }

      const unitPrice = variant.promotionalPrice ?? variant.sellingPrice;
      const lineTotal = unitPrice * line.quantity;
      const orderItemId = `oi-${crypto.randomUUID().slice(0, 8)}`;
      const isBundle =
        product.bundleComponents.some((b) => b.bundleVariantId === variant.id) ||
        Boolean(variant.baseStockVariantId && (variant.unitsPerPack ?? 1) > 1);

      orderItems.push({
        id: orderItemId,
        productId: product.id,
        variantId: variant.id,
        sku: variant.sku,
        productTitle: product.title,
        variantTitle: variant.title,
        businessLineSnapshot: product.businessLine ?? "WATER_FILTERS",
        categorySnapshot: product.category,
        presentationSnapshot: variant.title,
        stockUnitLabelSnapshot: variant.stockUnitLabel ?? "unidad",
        unitsPerPackSnapshot: variant.unitsPerPack ?? 1,
        imageUrl: variant.imageUrl ?? product.images[0]?.url ?? null,
        quantity: line.quantity,
        fulfilledQuantity: 0,
        returnedQuantity: 0,
        unitCostSnapshot: variant.purchaseCost,
        costIncompleteSnapshot: Boolean(variant.costIncomplete) || !(variant.purchaseCost > 0),
        unitPriceSnapshot: unitPrice,
        discountSnapshot: 0,
        allocatedShippingCop: 0,
        allocatedPaymentFeeCop: 0,
        refundedAmountCop: 0,
        taxRateSnapshot: product.taxRatePercent,
        lineTotal,
        isBundle,
      });

      subtotal += lineTotal;
      totalUnits += line.quantity;

      const expanded = expandVariantToPhysicalComponents(db, variant.id, line.quantity);
      for (const comp of expanded) {
        const key = `${orderItemId}:${comp.variantId}`;
        requiredComponentsByVariant.set(key, {
          variantId: comp.variantId,
          sku: comp.sku,
          productId: comp.productId,
          quantity: comp.quantityRequired,
          orderItemId,
        });
      }
    }

    // 2. Allocate and reserve physical inventory across active warehouses
    // Prefer warehouse in customer's city/department first, then by warehouse priority
    const destCity = input.customer.city.toLowerCase();
    const sortedWarehouses = [...db.warehouses]
      .filter((w) => w.status === "ACTIVE")
      .sort((a, b) => {
        const aLocal = destCity && a.city.toLowerCase().includes(destCity.slice(0, 4)) ? -1 : 0;
        const bLocal = destCity && b.city.toLowerCase().includes(destCity.slice(0, 4)) ? -1 : 0;
        if (aLocal !== bLocal) return aLocal - bLocal;
        return a.priority - b.priority;
      });

    const orderNumber = nextSequenceRef(db, "ORD");
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const allocations: Order["allocations"] = [];
    const isCashOnDelivery = input.paymentProvider === "CASH_ON_DELIVERY";
    const isFullCodImmediateCommit =
      isCashOnDelivery &&
      (input.codPaymentMode ?? "COD_FULL_ON_DELIVERY") === "COD_FULL_ON_DELIVERY";

    for (const req of requiredComponentsByVariant.values()) {
      let remainingToAllocate = req.quantity;

      for (const wh of sortedWarehouses) {
        if (remainingToAllocate <= 0) break;
        const level = db.inventoryLevels.find(
          (l) => l.variantId === req.variantId && l.warehouseId === wh.id,
        );
        if (!level || level.available <= 0) continue;

        const take = Math.min(level.available, remainingToAllocate);
        const prevOnHand = level.onHand;
        const prevAvail = level.available;

        level.available -= take;
        if (isFullCodImmediateCommit) {
          // Full Contra Entrega orders commit stock immediately for warehouse packing/dispatch
          // so the reservation never expires before carrier delivery.
          // Freight-prepaid COD orders (COD_SHIPPING_PREPAID) reserve stock for 30m until the freight advance is paid.
          level.committed += take;
        } else {
          level.reserved += take;
        }
        recomputeAndValidateInventoryLevel(level);

        remainingToAllocate -= take;

        allocations.push({
          id: `alloc-${crypto.randomUUID().slice(0, 8)}`,
          orderItemId: req.orderItemId,
          variantId: req.variantId,
          sku: req.sku,
          warehouseId: wh.id,
          quantity: take,
          status: isFullCodImmediateCommit ? "COMMITTED" : "RESERVED",
        });

        const holdExpiresIso = new Date(
          effectiveNowMs + (isFullCodImmediateCommit ? 14 * 24 * 60 : 30) * 60 * 1000,
        ).toISOString();
        const createdIso = new Date(effectiveNowMs).toISOString();

        db.reservations.push({
          id: `res-${crypto.randomUUID().slice(0, 8)}`,
          cartId: null,
          orderId,
          variantId: req.variantId,
          sku: req.sku,
          warehouseId: wh.id,
          quantity: take,
          status: isFullCodImmediateCommit ? "COMMITTED" : "ACTIVE",
          expiresAt: holdExpiresIso,
          createdAt: createdIso,
        });

        appendInventoryMovement(db, {
          productId: req.productId,
          variantId: req.variantId,
          sku: req.sku,
          warehouseId: wh.id,
          previousOnHand: prevOnHand,
          newOnHand: level.onHand,
          previousAvailable: prevAvail,
          newAvailable: level.available,
          quantityDelta: -take,
          category: isFullCodImmediateCommit ? "SALE_COMMIT" : "SALE_RESERVATION",
          reason: isFullCodImmediateCommit
            ? `Stock comprometido para despacho Contra Entrega del pedido ${orderNumber}`
            : `Reserva transaccional en checkout para pedido ${orderNumber}`,
          relatedDocumentId: orderId,
          relatedDocumentRef: orderNumber,
          userResponsible: input.customer.email,
        });
      }

      if (remainingToAllocate > 0) {
        throw new Error(
          `Stock disponible insuficiente para el componente SKU ${req.sku} (faltan ${remainingToAllocate} unidades).`,
        );
      }
    }

    // 3. Evaluate discount code (Single authoritative server rule with SKU/Pack eligibility)
    //    If a session coupon (e.g. VIDECOL5) is not eligible for the items in the cart,
    //    ignore the coupon gracefully (discountAmountCop = 0) instead of blocking the purchase with a 500 error.
    const isWholesale = input.customer.documentType === "NIT" || Boolean(input.customer.companyName);
    const {
      discount: evaluatedDiscount,
      discountAmountCop: rawDiscountAmountCop,
      lineDiscountsByVariantId,
      error: discountError,
    } = evaluateDiscountCode(
      db,
      input.discountCode,
      subtotal,
      totalUnits,
      isWholesale,
      orderItems.map((oi) => ({
        variantId: oi.variantId,
        sku: oi.sku,
        quantity: oi.quantity,
        lineTotal: oi.lineTotal,
      })),
    );
    const discount = discountError ? null : evaluatedDiscount;
    const discountAmountCop = discountError ? 0 : rawDiscountAmountCop;
    if (discount) {
      discount.usageCount += 1;
    }

    const netMerchandise = Math.max(0, subtotal - discountAmountCop);
    // Colombian IVA (19% included in consumer price; extracted for accounting transparency)
    const taxTotal = Math.round(netMerchandise - netMerchandise / 1.19);

    // Requirement 5 & 6:
    // - For orders paid 100% online (FULL_PREPAID): customer shipping charge is set to $0 COP ("Envío gratis")
    //   on the server, while actual internal carrier expense is preserved in `internalCarrierCostCop`.
    // - For Cash on Delivery (COD_SHIPPING_PREPAID or COD_FULL_ON_DELIVERY): explicit shipping charge is applied.
    const effectiveCodMode: CodPaymentMode =
      input.codPaymentMode ??
      (input.paymentProvider === "CASH_ON_DELIVERY"
        ? "COD_FULL_ON_DELIVERY"
        : "FULL_PREPAID");
    const isCodWorkflow =
      effectiveCodMode === "COD_SHIPPING_PREPAID" ||
      effectiveCodMode === "COD_FULL_ON_DELIVERY" ||
      input.paymentProvider === "CASH_ON_DELIVERY";

    const internalCarrierCostCop = Math.max(0, input.shippingCostCop || 12900);
    const finalShippingCost = isCodWorkflow ? Math.max(0, input.shippingCostCop) : 0;
    const total = netMerchandise + finalShippingCost;

    // Amount due online right now vs. Remaining balance to collect upon delivery:
    // - FULL_PREPAID: amountDueNowCop = total, remainingBalanceOnDeliveryCop = 0
    // - COD_SHIPPING_PREPAID ("Paga el envío ahora y los productos al recibir"):
    //     amountDueNowCop = finalShippingCost, remainingBalanceOnDeliveryCop = netMerchandise (never charges shipping twice!)
    // - COD_FULL_ON_DELIVERY: amountDueNowCop = 0, remainingBalanceOnDeliveryCop = total
    const amountDueNowCop =
      effectiveCodMode === "COD_SHIPPING_PREPAID"
        ? finalShippingCost
        : effectiveCodMode === "COD_FULL_ON_DELIVERY"
          ? 0
          : total;
    const remainingBalanceOnDeliveryCop =
      effectiveCodMode === "COD_SHIPPING_PREPAID"
        ? netMerchandise
        : effectiveCodMode === "COD_FULL_ON_DELIVERY"
          ? total
          : 0;

    // 3b. Proportionally allocate shared discounts, shipping, and estimated gateway fees across orderItems
    //     with exact integer remainder handling so the sum of item allocations equals the order totals.
    const estimatedGatewayFeeTotal =
      input.paymentProvider === "WOMPI" || input.paymentProvider === "MERCADO_PAGO"
        ? Math.round(total * 0.029 + 800)
        : 0;

    if (orderItems.length > 0 && subtotal > 0) {
      const hasLineSpecificDiscounts =
        lineDiscountsByVariantId && Object.keys(lineDiscountsByVariantId).length > 0;
      let remDiscount = discountAmountCop;
      let remShipping = finalShippingCost;
      let remFee = estimatedGatewayFeeTotal;

      for (let i = 0; i < orderItems.length; i++) {
        const item = orderItems[i];
        const isLast = i === orderItems.length - 1;
        const weight = item.lineTotal / subtotal;

        const itemDisc = hasLineSpecificDiscounts
          ? Math.min(
              remDiscount,
              lineDiscountsByVariantId![item.variantId] ?? 0,
            )
          : isLast
            ? Math.max(0, remDiscount)
            : Math.min(remDiscount, Math.round(discountAmountCop * weight));
        remDiscount -= itemDisc;

        const itemShip = isLast
          ? Math.max(0, remShipping)
          : Math.min(remShipping, Math.round(finalShippingCost * weight));
        remShipping -= itemShip;

        const itemFee = isLast
          ? Math.max(0, remFee)
          : Math.min(remFee, Math.round(estimatedGatewayFeeTotal * weight));
        remFee -= itemFee;

        item.discountSnapshot = itemDisc;
        item.allocatedShippingCop = itemShip;
        item.allocatedPaymentFeeCop = itemFee;
      }
    }

    // 4. Upsert Customer CRM profile
    const emailClean = input.customer.email.trim().toLowerCase();
    let customer = db.customers.find((c) => c.email.toLowerCase() === emailClean);
    const addressObj: CustomerAddress = {
      id: `addr-${crypto.randomUUID().slice(0, 6)}`,
      label: "Dirección de Entrega",
      recipient: `${input.customer.firstName.trim()} ${input.customer.lastName.trim()}`,
      phone: input.customer.phone.trim(),
      addressLine1: input.customer.addressLine1.trim(),
      neighborhood: input.customer.neighborhood?.trim(),
      city: input.customer.city.trim(),
      department: input.customer.department.trim(),
      country: "Colombia",
      isDefault: true,
    };

    if (!customer) {
      customer = {
        id: `cust-${crypto.randomUUID().slice(0, 8)}`,
        email: emailClean,
        firstName: input.customer.firstName.trim(),
        lastName: input.customer.lastName.trim(),
        phone: input.customer.phone.trim(),
        documentType: input.customer.documentType,
        documentNumber: input.customer.documentNumber.trim(),
        companyName: input.customer.companyName?.trim() || null,
        isWholesale,
        marketingConsent: true,
        whatsappConsent: true,
        tags: isWholesale ? ["B2B", "Nuevo Cliente"] : ["Nuevo Cliente"],
        segments: [input.customer.department],
        internalNotes: null,
        totalOrders: isFullCodImmediateCommit ? 1 : 0,
        totalSpentCop: isFullCodImmediateCommit ? total : 0,
        addresses: [addressObj],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.customers.unshift(customer);
    } else {
      if (isFullCodImmediateCommit) {
        customer.totalOrders += 1;
        customer.totalSpentCop += total;
        if (!customer.tags.includes("Cliente Recurrente")) {
          customer.tags.push("Cliente Recurrente");
        }
      }
      customer.addresses.unshift(addressObj);
      customer.updatedAt = new Date().toISOString();
    }

    const trackingToken = signTrackingToken(orderNumber, emailClean);
    const paymentTransactionRef = generateUnpredictablePaymentReference(input.paymentProvider);
    const nowIso = new Date(effectiveNowMs).toISOString();
    const reservationExpiresAtIso = isFullCodImmediateCommit
      ? null
      : new Date(effectiveNowMs + 30 * 60 * 1000).toISOString();
    const gatewayPayableCop = amountDueNowCop > 0 ? amountDueNowCop : total;
    const amountInCents = Math.round(gatewayPayableCop * 100);
    const integritySignature = computeWompiIntegritySignature(
      paymentTransactionRef,
      amountInCents,
      "COP",
    );

    const isManualTransfer = input.paymentProvider === "MANUAL_TRANSFER";
    const resolvedTransferChannel = isManualTransfer
      ? resolveTransferChannelFromInput(input.transferChannel, input.paymentMethodLabel)
      : null;
    const transferChannelMeta = resolvedTransferChannel
      ? VIDECOL_TRANSFER_CHANNELS[resolvedTransferChannel]
      : null;

    const orderTags: string[] = [];
    if (finalShippingCost === 0) orderTags.push("Envío Gratis");
    if (isCodWorkflow) orderTags.push("Pago Contra Entrega");
    if (effectiveCodMode === "COD_SHIPPING_PREPAID") {
      orderTags.push("Anticipo Envío Online + Productos al Recibir");
    }
    if (isManualTransfer && transferChannelMeta) {
      orderTags.push("Transferencia pendiente de verificación");
      orderTags.push(`Canal: ${transferChannelMeta.label}`);
    }
    const isPreviewDeployment = process.env.VERCEL_ENV === "preview";
    if (isPreviewDeployment) {
      orderTags.push("PREVIEW_TEST_ORDER");
    }

    // Evaluate actual customer delivery history from historical orders in db.orders
    const docClean = `${input.customer.documentType} ${input.customer.documentNumber.trim()}`.toLowerCase();
    const phoneDigits = input.customer.phone.replace(/\D+/g, "");
    const priorCustomerOrders = db.orders.filter(
      (o) =>
        o.customerEmail.toLowerCase() === emailClean ||
        o.customerDocument.toLowerCase() === docClean ||
        (phoneDigits.length >= 10 && o.customerPhone.replace(/\D+/g, "") === phoneDigits),
    );
    const previousDeliveredCount = priorCustomerOrders.filter(
      (o) =>
        o.fulfillmentLifecycleStatus === "DELIVERED" ||
        o.codControl?.codDeliveryStatus === "DELIVERED" ||
        o.codControl?.codDeliveryStatus === "COD_COLLECTION_CONFIRMED",
    ).length;
    const previousRefusedCount = priorCustomerOrders.filter(
      (o) =>
        o.codControl?.codDeliveryStatus === "REFUSED" ||
        o.codControl?.codDeliveryStatus === "RETURNED",
    ).length;
    const unresolvedIssuesCount = priorCustomerOrders.filter(
      (o) =>
        o.codControl?.codDeliveryStatus === "DELIVERY_ATTEMPT_FAILED" ||
        o.codControl?.codDeliveryStatus === "REFUSED" ||
        o.codControl?.codDeliveryStatus === "RETURNING_TO_SENDER",
    ).length;

    const historyClassification: "KNOWN_GOOD" | "HAS_REFUSALS" | "UNKNOWN_HISTORY" =
      previousRefusedCount > 0 || unresolvedIssuesCount > 0
        ? "HAS_REFUSALS"
        : previousDeliveredCount > 0
          ? "KNOWN_GOOD"
          : "UNKNOWN_HISTORY";

    const codControl: OrderCodControlInfo = {
      codPaymentMode: effectiveCodMode,
      preferredCarrierCode: isCodWorkflow ? "COORDINADORA" : input.carrierCode,
      confirmationStatus: "AWAITING_CONFIRMATION",
      confirmationChannel: db.codSettings?.automatedMessagingConfigured
        ? "WHATSAPP_MANUAL"
        : "API_UNCONFIGURED",
      confirmedAt: null,
      confirmedBy: null,
      shippingPrepaymentRequired: effectiveCodMode === "COD_SHIPPING_PREPAID",
      shippingPrepaidAmountCop: 0,
      shippingPrepaidAt: null,
      shippingPrepaidTransactionRef: null,
      amountDueNowCop,
      paidAmountCop: 0,
      remainingBalanceOnDeliveryCop,
      codDeliveryStatus:
        effectiveCodMode === "COD_SHIPPING_PREPAID" || !isCodWorkflow
          ? "AWAITING_SHIPPING_PAYMENT"
          : "AWAITING_CONFIRMATION",
      carrierSettlementStatus: isCodWorkflow ? "COLLECTION_PENDING" : "NOT_APPLICABLE",
      carrierSettlementRef: null,
      carrierSettledAt: null,
      outboundCarrierCostCop: internalCarrierCostCop,
      returnCarrierCostCop: 0,
      codCollectionFeeCop: isCodWorkflow ? Math.round(remainingBalanceOnDeliveryCop * 0.03) : 0,
      customerDeliveryHistory: {
        classification: historyClassification,
        previousDeliveredCount,
        previousRefusedCount,
        unresolvedIssuesCount,
        carrierPortalProbabilityScore: null,
        reviewedByAdmin: false,
        reviewedByEmail: null,
        reviewedAt: null,
        reviewNotes: null,
      },
      returnRestockApproved: false,
      returnInspectedAt: null,
      advancePaymentRefundPolicyNote:
        db.codSettings?.cancellationAndAdvanceRefundPolicy ?? null,
    };

    const transferReconciliation: OrderTransferReconciliationInfo | null =
      isManualTransfer && transferChannelMeta
        ? {
            status: "PENDING_VERIFICATION",
            channel: transferChannelMeta.code,
            channelLabel: transferChannelMeta.label,
            recipientName: transferChannelMeta.recipientName,
            recipientNit: transferChannelMeta.recipientNit,
            recipientAccountLabel: transferChannelMeta.accountLabel,
            recipientAccountIdentifier: transferChannelMeta.accountIdentifier,
            instructions: transferChannelMeta.instructions,
            expectedAmountCop: total,
            confirmedAmountCop: null,
            bankMovementReference: null,
            confirmedByEmail: null,
            confirmedByRole: null,
            confirmedAt: null,
            reviewReason: null,
          }
        : null;

    const validReplenishmentDays =
      input.cartridgeReplenishmentReminderDays === 90 ||
      input.cartridgeReplenishmentReminderDays === 180 ||
      input.cartridgeReplenishmentReminderDays === 365
        ? input.cartridgeReplenishmentReminderDays
        : null;
    const cartridgeReplenishmentScheduledFor = validReplenishmentDays
      ? new Date(effectiveNowMs + validReplenishmentDays * 24 * 60 * 60 * 1000).toISOString()
      : null;
    if (validReplenishmentDays && !orderTags.includes(`Reposición Cartucho ${validReplenishmentDays}d`)) {
      orderTags.push(`Reposición Cartucho ${validReplenishmentDays}d`);
    }

    const draftLinesSnapshot: CheckoutDraftLineSnapshot[] = orderItems.map((oi) => ({
      variantId: oi.variantId,
      sku: oi.sku,
      productTitle: oi.productTitle,
      variantTitle: oi.variantTitle,
      quantity: oi.quantity,
      unitsPerPack: oi.unitsPerPackSnapshot ?? 1,
      weightGrams:
        db.products
          .flatMap((p) => p.variants)
          .find((v) => v.id === oi.variantId)?.weightGrams ?? 500,
      physicalComponents: expandVariantToPhysicalComponents(db, oi.variantId, oi.quantity).map(
        (c) => ({
          variantId: c.variantId,
          sku: c.sku,
          quantityRequired: c.quantityRequired,
        }),
      ),
      unitPriceCop: oi.unitPriceSnapshot,
      lineSubtotalCop: oi.lineTotal,
      discountCop: oi.discountSnapshot ?? 0,
    }));

    const draftSnapshot: CheckoutDraftSnapshot = {
      storeId: "samba_pet",
      checkoutIdempotencyKey: cleanCheckoutIdem ?? orderId,
      checkoutPayloadHash: computedPayloadHash,
      lines: draftLinesSnapshot,
      subtotalCop: subtotal,
      discountCode: discount?.code ?? null,
      discountTotalCop: discountAmountCop,
      taxTotalCop: taxTotal,
      shippingCostCop: finalShippingCost,
      totalCop: total,
      amountDueNowCop,
      remainingBalanceOnDeliveryCop,
      paymentProvider: input.paymentProvider,
      codPaymentMode: effectiveCodMode,
      preferredWarehouseId: allocations[0]?.warehouseId ?? sortedWarehouses[0]?.id ?? "wh-bog-01",
      createdAt: nowIso,
    };
    if (!db.checkoutDrafts) db.checkoutDrafts = {};
    db.checkoutDrafts[draftSnapshot.checkoutIdempotencyKey] = draftSnapshot;

    const order: Order = {
      id: orderId,
      orderNumber,
      trackingToken,
      checkoutIdempotencyKey: cleanCheckoutIdem ?? null,
      checkoutPayloadHash: computedPayloadHash,
      checkoutDraftSnapshot: draftSnapshot,
      reservationExpiresAt: reservationExpiresAtIso,
      transferChannel: resolvedTransferChannel,
      transferReconciliation,
      cartridgeReplenishmentReminderDays: validReplenishmentDays,
      cartridgeReplenishmentScheduledFor,
      cartridgeReplenishmentSentAt: null,
      source: isWholesale ? "WHOLESALE" : "ONLINE",
      customerId: customer.id,
      customerName: `${customer.firstName} ${customer.lastName}`,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      customerDocument: `${customer.documentType} ${customer.documentNumber}`,
      shippingAddress: addressObj,
      status: isCashOnDelivery ? "processing" : "pending_payment",
      paymentStatus: "pending",
      paymentLifecycleStatus: "PENDING",
      fulfillmentStatus: isCashOnDelivery ? "processing" : "unfulfilled",
      fulfillmentLifecycleStatus: isCashOnDelivery ? "PROCESSING" : "UNFULFILLED",
      currencyCode: "COP",
      subtotal,
      discountTotal: discountAmountCop,
      discountCode: discount?.code ?? null,
      taxTotal,
      shippingCost: finalShippingCost,
      internalCarrierCostCop,
      total,
      amountDueNowCop,
      paidAmountCop: 0,
      refundedAmountCop: 0,
      remainingBalanceOnDeliveryCop,
      isTestOrder: isPreviewDeployment,
      codControl,
      paymentProvider: input.paymentProvider,
      paymentMethodLabel: input.paymentMethodLabel,
      paymentTransactionRef,
      externalProviderRef: null,
      invoiceReference: null,
      notes: input.customer.notes?.trim() || null,
      internalNotes: `Transportadora: ${input.carrierCode}${
        effectiveCodMode === "COD_SHIPPING_PREPAID"
          ? ` · ANTICIPO ENVÍO A PAGAR AHORA: $${amountDueNowCop.toLocaleString("es-CO")} COP · SALDO PRODUCTOS AL RECIBIR: $${remainingBalanceOnDeliveryCop.toLocaleString("es-CO")} COP`
          : isCodWorkflow
            ? ` · RECAUDO CONTRA ENTREGA: $${remainingBalanceOnDeliveryCop.toLocaleString("es-CO")} COP`
            : " · ENVÍO GRATIS (100% PREPAGO ONLINE)"
      }`,
      tags: orderTags,
      items: orderItems,
      allocations,
      timeline: [
        {
          id: `ev-${crypto.randomUUID().slice(0, 6)}`,
          type: isCashOnDelivery ? "COD_ORDER_CONFIRMED" : "ORDER_CREATED",
          title:
            effectiveCodMode === "COD_SHIPPING_PREPAID"
              ? "Pedido Contra Entrega con Anticipo de Envío creado"
              : isCashOnDelivery
                ? "Pedido Contra Entrega confirmado y stock comprometido para despacho"
                : "Pedido creado con Envío Gratis y stock reservado",
          description:
            effectiveCodMode === "COD_SHIPPING_PREPAID"
              ? `Pedido ${orderNumber}: Anticipo de envío a pagar ahora: $${amountDueNowCop.toLocaleString("es-CO")} COP. Saldo productos a recaudar en entrega: $${remainingBalanceOnDeliveryCop.toLocaleString("es-CO")} COP.`
              : isCashOnDelivery
                ? `Pedido ${orderNumber} confirmado bajo modalidad Pago Contra Entrega. Recaudo al entregar: $${total.toLocaleString("es-CO")} COP.`
                : `Reserva transaccional activa por 30 minutos para ${orderNumber}. Envío Gratis ($0 COP). Total: $${total.toLocaleString("es-CO")} COP.`,
          actor: "Checkout Samba Pet",
          createdAt: nowIso,
        },
      ],
      shipmentIds: [],
      returnIds: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.orders.unshift(order);

    if (isCashOnDelivery) {
      // Cancel any pending abandoned-cart reminders since the customer completed their Contra Entrega purchase
      markAbandonedCartConvertedInTx(db, {
        customerEmail: order.customerEmail,
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderTotalCop: order.total,
      });

      outbox.notify({
        idempotencyKey: `notif-cod-created-${order.orderNumber}`,
        channel: "EMAIL",
        recipient: order.customerEmail,
        eventTrigger: "order.created",
        title: `Pedido Contra Entrega Confirmado · ${order.orderNumber}`,
        body: `Tu pedido ${order.orderNumber} está en alistamiento. Pagarás $${order.total.toLocaleString("es-CO")} COP al recibir en ${order.shippingAddress.city}.`,
      });

      void sendOrderConfirmationEmail(order, {
        externalTransactionId: `CONTRA-ENTREGA-${order.paymentTransactionRef}`,
      }).catch(() => undefined);
    }

    const wompiCfg = inspectWompiConfiguration({
      runtimeLiveAuthorized: db.wompiRuntimeAuth?.livePaymentsExplicitlyAuthorized,
    });

    const paymentTx: PaymentTransaction = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      reference: paymentTransactionRef,
      provider: input.paymentProvider,
      environment: wompiCfg.environment,
      externalTransactionId: null,
      paymentMethodType: input.paymentMethodLabel,
      amountCop: gatewayPayableCop,
      amountInCents,
      currencyCode: "COP",
      integritySignature,
      status: "PENDING",
      settlementStatus: "PENDING_APPROVAL",
      disbursementReference: null,
      settledAt: null,
      finalizedAt: null,
      merchantId: process.env.WOMPI_MERCHANT_ID?.trim() || null,
      merchantLegalName: "SAMBA PET S.A.S.",
      history: [
        {
          fromState: null,
          toState: "CREATED",
          reason: `Sesión de pago creada para ${order.orderNumber}`,
          actor: "Checkout Samba Pet",
          externalTransactionId: null,
          timestamp: nowIso,
        },
        {
          fromState: "CREATED",
          toState: "PENDING",
          reason: `Esperando confirmación de pasarela (${input.paymentProvider})`,
          actor: "Checkout Samba Pet",
          externalTransactionId: null,
          timestamp: nowIso,
        },
      ],
      reconciliationAttempts: 0,
      lastReconciledAt: null,
      errorMessage: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.payments.unshift(paymentTx);

    outbox.emit("order.created", {
      orderId: order.id,
      orderNumber: order.orderNumber,
      total: order.total,
      customerName: order.customerName,
    });
    outbox.emit("inventory.updated", { orderNumber: order.orderNumber });

    if (input.autoConfirmPayment) {
      confirmOrderPaymentInternal(db, outbox, {
        orderId: order.id,
        idempotencyKey: input.idempotencyKey ?? paymentTransactionRef,
        externalProviderRef: `AUTH-${Date.now()}`,
        amountInCents,
        currency: "COP",
        reference: paymentTransactionRef,
        actor: `Pasarela ${input.paymentProvider}`,
      });
    }

    return order;
  });
}

function confirmOrderPaymentInternal(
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
  input: {
    orderId: string;
    idempotencyKey: string;
    externalProviderRef?: string;
    amountInCents?: number | null;
    currency?: string | null;
    reference?: string | null;
    actor?: string;
  },
): { order: Order; duplicateIgnored: boolean } {
  // Idempotency protection: reject duplicate payment webhooks safely
  if (db.processedIdempotencyKeys.includes(input.idempotencyKey)) {
    const existingOrder = db.orders.find((o) => o.id === input.orderId);
    if (!existingOrder) throw new Error("Pedido no encontrado.");
    return { order: existingOrder, duplicateIgnored: true };
  }

  const order = db.orders.find((o) => o.id === input.orderId);
  if (!order) throw new Error("Pedido no encontrado.");

  const cleanExtRef = input.externalProviderRef?.trim();

  // CRIT-01: Prevent cross-order transaction ID binding (an externalProviderRef already bound
  // to another orderId in db.orders or db.payments must never be reused to approve a different order)
  if (cleanExtRef) {
    const conflictingOrder = db.orders.find(
      (o) =>
        o.id !== order.id &&
        ((o.externalProviderRef && o.externalProviderRef.trim() === cleanExtRef) ||
          (o.codControl?.shippingPrepaidTransactionRef &&
            o.codControl.shippingPrepaidTransactionRef.trim() === cleanExtRef)),
    );
    const conflictingPayment = (db.payments ?? []).find(
      (p) =>
        p.orderId !== order.id &&
        (p.status === "APPROVED" || p.status === "DUPLICATE_SURPLUS_HOLD") &&
        p.externalTransactionId &&
        p.externalTransactionId.trim() === cleanExtRef,
    );
    if (conflictingOrder || conflictingPayment) {
      throw new Error(
        `Conflicto de integridad de pagos (CRIT-01): El identificador de transacción externa '${cleanExtRef}' ya está vinculado a otro pedido y no puede reutilizarse para aprobar '${order.orderNumber}'.`,
      );
    }
  }

  // Entrega 3.5 Row 3: Distinct second approved charge for an already-paid balance ->
  // Record surplus as DUPLICATE_SURPLUS_HOLD and create DUPLICATE_APPROVED_CHARGE incident
  // without duplicating stock deduction, shipment, or auto-refunding!
  if (order.paymentStatus === "paid" || order.paymentLifecycleStatus === "APPROVED") {
    db.processedIdempotencyKeys.push(input.idempotencyKey);
    if (
      cleanExtRef &&
      order.externalProviderRef &&
      cleanExtRef !== order.externalProviderRef.trim() &&
      !(db.payments ?? []).some(
        (p) =>
          p.orderId === order.id &&
          p.externalTransactionId === cleanExtRef &&
          p.status === "DUPLICATE_SURPLUS_HOLD",
      )
    ) {
      const nowDupIso = new Date().toISOString();
      const surplusCop =
        typeof input.amountInCents === "number" && input.amountInCents > 0
          ? Math.round(input.amountInCents / 100)
          : order.total;
      const incId = `pinc-${crypto.randomUUID().slice(0, 8)}`;
      const wompiCfg = inspectWompiConfiguration({
        runtimeLiveAuthorized: db.wompiRuntimeAuth?.livePaymentsExplicitlyAuthorized,
      });
      const incident: PaymentIncident = {
        id: incId,
        storeId: "samba_pet",
        type: "DUPLICATE_APPROVED_CHARGE",
        provider: order.paymentProvider === "MERCADO_PAGO" ? "MERCADO_PAGO" : "WOMPI",
        environment: wompiCfg.environment,
        externalTransactionId: cleanExtRef,
        reference: input.reference ?? order.paymentTransactionRef,
        orderId: order.id,
        orderNumber: order.orderNumber,
        amountCop: surplusCop,
        currencyCode: "COP",
        surplusHoldCop: surplusCop,
        blockDispatch: false,
        resolved: false,
        maskedSummary: `Segundo cobro aprobado distinto (${cleanExtRef.slice(0, 6)}***) retenido como excedente DUPLICATE_SURPLUS_HOLD por $${surplusCop.toLocaleString("es-CO")} COP sobre pedido ${order.orderNumber} (sin duplicar despacho ni inventario).`,
        createdAt: nowDupIso,
        updatedAt: nowDupIso,
      };
      if (!Array.isArray(db.paymentIncidents)) db.paymentIncidents = [];
      db.paymentIncidents.unshift(incident);

      const surplusTx: PaymentTransaction = {
        id: `pay-${crypto.randomUUID().slice(0, 8)}`,
        storeId: "samba_pet",
        orderId: order.id,
        orderNumber: order.orderNumber,
        reference: input.reference ?? order.paymentTransactionRef,
        provider: order.paymentProvider,
        environment: wompiCfg.environment,
        externalTransactionId: cleanExtRef,
        paymentMethodType: order.paymentMethodLabel,
        amountCop: surplusCop,
        amountInCents: Math.round(surplusCop * 100),
        surplusHoldCop: surplusCop,
        incidentId: incId,
        currencyCode: "COP",
        integritySignature: "SURPLUS_HOLD",
        status: "DUPLICATE_SURPLUS_HOLD",
        settlementStatus: "DUPLICATE_SURPLUS_HOLD",
        history: [
          {
            fromState: "APPROVED",
            toState: "DUPLICATE_SURPLUS_HOLD",
            reason: incident.maskedSummary,
            actor: input.actor ?? "Conciliación Samba Pet",
            externalTransactionId: cleanExtRef,
            timestamp: nowDupIso,
          },
        ],
        reconciliationAttempts: 1,
        lastReconciledAt: nowDupIso,
        errorMessage: null,
        createdAt: nowDupIso,
        updatedAt: nowDupIso,
      };
      db.payments.unshift(surplusTx);
      order.timeline.push({
        id: `ev-${crypto.randomUUID().slice(0, 6)}`,
        type: "DUPLICATE_APPROVED_CHARGE",
        title: "⚠️ Segundo Cobro Aprobado Retenido (DUPLICATE_SURPLUS_HOLD)",
        description: incident.maskedSummary,
        actor: input.actor ?? "Conciliación Samba Pet",
        createdAt: nowDupIso,
      });
      return { order, duplicateIgnored: false };
    }
    return { order, duplicateIgnored: true };
  }

  // CRIT-02: If this is a COD_SHIPPING_PREPAID order whose freight advance ($15,000 COP) is ALREADY
  // confirmed (`partially_paid`), and a duplicate/retry notification for that same freight advance
  // arrives (even with a new idempotencyKey from API sync), idempotently ignore it while preserving
  // paidAmountCop, remainingBalanceOnDeliveryCop, and refundedAmountCop!
  const freightAdvanceCents = Math.round(
    (order.amountDueNowCop ?? order.shippingCost) * 100,
  );
  if (
    order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
    (order.paymentStatus === "partially_paid" ||
      order.paymentLifecycleStatus === "PARTIALLY_PAID") &&
    (input.amountInCents === undefined ||
      input.amountInCents === null ||
      Math.round(input.amountInCents) === freightAdvanceCents)
  ) {
    db.processedIdempotencyKeys.push(input.idempotencyKey);
    return { order, duplicateIgnored: true };
  }

  // Server-side authoritative validation of amount, currency, and reference
  const isShippingAdvanceOnly =
    order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
    (order.amountDueNowCop ?? 0) > 0 &&
    (order.remainingBalanceOnDeliveryCop ?? 0) > 0 &&
    order.paymentStatus !== "partially_paid";
  const defaultInstallmentInCents = Math.round(
    (isShippingAdvanceOnly
      ? (order.amountDueNowCop ?? order.shippingCost)
      : order.total) * 100,
  );
  const effectiveAmountInCents =
    input.amountInCents === undefined ? defaultInstallmentInCents : input.amountInCents;

  const validation = validateAuthoritativeOrderPayment({
    order,
    amountInCents: effectiveAmountInCents,
    currency: input.currency,
    reference: input.reference,
  });
  if (!validation.valid) {
    throw new Error(validation.error ?? "Validación de parámetros de pago fallida.");
  }

  db.processedIdempotencyKeys.push(input.idempotencyKey);

  // Convert RESERVED stock to COMMITTED stock atomically.
  // Entrega 3.5 Row 6: Revalidate ALL released allocations under transaction lock BEFORE mutating stock.
  // If any SKU ran out after reservation expiration, record payment, mark `paidWithoutStock = true` ("Pagado sin stock"),
  // create `LATE_PAYMENT_OUT_OF_STOCK` incident blocking guide creation, and never partially deduct stock!
  let latePaymentStockConflict = false;
  const conflictSkus: string[] = [];

  for (const alloc of order.allocations) {
    if (alloc.status === "RELEASED") {
      const level = db.inventoryLevels.find(
        (l) => l.variantId === alloc.variantId && l.warehouseId === alloc.warehouseId,
      );
      if (!level || level.available < alloc.quantity) {
        latePaymentStockConflict = true;
        conflictSkus.push(
          `${alloc.sku} (req: ${alloc.quantity}, disp: ${level?.available ?? 0})`,
        );
      }
    }
  }

  if (!latePaymentStockConflict) {
    for (const alloc of order.allocations) {
      const level = db.inventoryLevels.find(
        (l) => l.variantId === alloc.variantId && l.warehouseId === alloc.warehouseId,
      );
      if (!level) throw new Error(`Inventario no encontrado para SKU ${alloc.sku}.`);

      const prevOnHand = level.onHand;
      const prevAvail = level.available;

      if (alloc.status === "RESERVED") {
        level.reserved = Math.max(0, level.reserved - alloc.quantity);
        level.committed += alloc.quantity;
        alloc.status = "COMMITTED";
      } else if (alloc.status === "RELEASED") {
        level.available -= alloc.quantity;
        level.committed += alloc.quantity;
        alloc.status = "COMMITTED";
      } else {
        continue;
      }

      recomputeAndValidateInventoryLevel(level);

      appendInventoryMovement(db, {
        productId: level.productId,
        variantId: level.variantId,
        sku: level.sku,
        warehouseId: level.warehouseId,
        previousOnHand: prevOnHand,
        newOnHand: level.onHand,
        previousAvailable: prevAvail,
        newAvailable: level.available,
        quantityDelta: level.available - prevAvail,
        category: "SALE_COMMIT",
        reason: `Pago confirmado (${input.idempotencyKey}) para pedido ${order.orderNumber}: reserva pasa a comprometido`,
        relatedDocumentId: order.id,
        relatedDocumentRef: order.orderNumber,
        userResponsible: input.actor ?? "Webhook Pasarela",
      });
    }
  }

  for (const res of db.reservations) {
    if (res.orderId === order.id && res.status === "ACTIVE") {
      res.status = "COMMITTED";
    }
  }

  const nowIso = new Date().toISOString();
  const isShippingAdvanceConfirmation =
    order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
    (order.remainingBalanceOnDeliveryCop ?? 0) > 0 &&
    (order.paymentStatus === "pending" || order.paymentStatus === "failed" || order.paymentStatus === "expired") &&
    Math.round(effectiveAmountInCents ?? 0) ===
      Math.round((order.amountDueNowCop ?? order.shippingCost) * 100);

  if (latePaymentStockConflict) {
    order.paidWithoutStock = true;
    if (!order.tags.includes("PAGADO_SIN_STOCK")) {
      order.tags.push("PAGADO_SIN_STOCK");
    }
    if (isShippingAdvanceConfirmation && order.codControl) {
      // SEC-03B: When a freight-only advance ($15,000 COP) arrives after stock expired and ran out,
      // recognize ONLY the $15,000 COP freight received, preserve the $300,000 COP remaining balance,
      // and hold the order (`on_hold`) for manual resolution.
      const shippingPaid = order.amountDueNowCop ?? order.shippingCost;
      order.paymentStatus = "partially_paid";
      order.paymentLifecycleStatus = "PARTIALLY_PAID";
      order.status = "on_hold";
      order.paidAmountCop = shippingPaid;
      order.remainingBalanceOnDeliveryCop = Math.max(0, order.total - shippingPaid);
      order.codControl.shippingPrepaidAmountCop = shippingPaid;
      order.codControl.shippingPrepaidAt = nowIso;
      order.codControl.shippingPrepaidTransactionRef =
        input.externalProviderRef ?? input.idempotencyKey;
      order.codControl.paidAmountCop = shippingPaid;
      order.codControl.remainingBalanceOnDeliveryCop = order.remainingBalanceOnDeliveryCop;
      order.codControl.codDeliveryStatus = "AWAITING_CONFIRMATION";
    } else {
      order.paymentStatus = "paid";
      order.paymentLifecycleStatus = "APPROVED";
      order.status = "on_hold";
      order.paidAmountCop = order.total;
      order.remainingBalanceOnDeliveryCop = 0;
    }
    if (!order.tags.includes("LATE_PAYMENT_STOCK_CONFLICT")) {
      order.tags.push("LATE_PAYMENT_STOCK_CONFLICT");
    }
    if (!order.tags.includes("REQUIRES_MANUAL_RESOLUTION")) {
      order.tags.push("REQUIRES_MANUAL_RESOLUTION");
    }
    const conflictNote = `Pago aprobado tardíamente tras expiración de reserva, pero otro comprador adquirió las últimas unidades (${conflictSkus.join(", ")}). Monto reconocido en libro mayor: $${(order.paidAmountCop ?? 0).toLocaleString("es-CO")} COP; despacho retenido (on_hold) para resolución manual.`;
    order.internalNotes = order.internalNotes
      ? `${order.internalNotes} | ${conflictNote}`
      : conflictNote;
    order.timeline.push({
      id: `evt-${crypto.randomUUID().slice(0, 6)}`,
      type: "LATE_PAYMENT_STOCK_CONFLICT",
      title: "⚠️ Pago Tardío con Conflicto de Stock (Requiere Resolución)",
      description: conflictNote,
      actor: input.actor ?? "Webhook Pasarela",
      createdAt: nowIso,
    });
    outbox.notify({
      idempotencyKey: `late-conflict-${order.id}-${input.idempotencyKey}`,
      recipient: "admin@sambapet.co",
      eventTrigger: "order.payment_updated",
      title: `⚠️ Pagado sin stock: ${order.orderNumber}`,
      body: conflictNote,
    });
    if (!Array.isArray(db.paymentIncidents)) db.paymentIncidents = [];
    db.paymentIncidents.unshift({
      id: `pinc-${crypto.randomUUID().slice(0, 8)}`,
      storeId: "samba_pet",
      type: "LATE_PAYMENT_OUT_OF_STOCK",
      provider: order.paymentProvider === "MERCADO_PAGO" ? "MERCADO_PAGO" : "WOMPI",
      environment: inspectWompiConfiguration().environment,
      externalTransactionId: input.externalProviderRef ?? null,
      reference: input.reference ?? order.paymentTransactionRef,
      orderId: order.id,
      orderNumber: order.orderNumber,
      amountCop: order.paidAmountCop ?? order.total,
      currencyCode: "COP",
      blockDispatch: true,
      resolved: false,
      maskedSummary: `Pagado sin stock en ${order.orderNumber}: guía bloqueada hasta reposición o reembolso.`,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  } else if (isShippingAdvanceConfirmation && order.codControl) {
    if (order.fulfillmentStatus === "cancelled") {
      order.fulfillmentStatus = "unfulfilled";
      order.fulfillmentLifecycleStatus = "UNFULFILLED";
    }
    // Requirement 6B: "Paga el envío ahora y los productos al recibir"
    // Treat the shipping payment as a partial payment of the order total; keep the order marked
    // partially paid until the remaining product balance is confirmed upon delivery.
    const shippingPaid = order.amountDueNowCop ?? order.shippingCost;
    order.paymentStatus = "partially_paid";
    order.paymentLifecycleStatus = "PARTIALLY_PAID";
    order.status = "processing";
    order.paidAmountCop = shippingPaid;
    order.remainingBalanceOnDeliveryCop = Math.max(0, order.total - shippingPaid);
    order.codControl.shippingPrepaidAmountCop = shippingPaid;
    order.codControl.shippingPrepaidAt = nowIso;
    order.codControl.shippingPrepaidTransactionRef =
      input.externalProviderRef ?? input.idempotencyKey;
    order.codControl.paidAmountCop = shippingPaid;
    order.codControl.remainingBalanceOnDeliveryCop = order.remainingBalanceOnDeliveryCop;
    order.codControl.codDeliveryStatus =
      order.codControl.confirmationStatus === "CONFIRMED_BY_CUSTOMER" ||
      order.codControl.confirmationStatus === "CONFIRMED_MANUAL_ADMIN"
        ? "READY_FOR_DISPATCH"
        : "AWAITING_CONFIRMATION";
  } else {
    order.paymentStatus = "paid";
    order.paymentLifecycleStatus = "APPROVED";
    if (order.fulfillmentStatus === "cancelled") {
      order.fulfillmentStatus = "unfulfilled";
      order.fulfillmentLifecycleStatus = "UNFULFILLED";
    }
    order.status = order.fulfillmentLifecycleStatus === "DELIVERED" ? "completed" : "paid";
    order.paidAmountCop = order.total;
    order.remainingBalanceOnDeliveryCop = 0;
    if (order.codControl) {
      order.codControl.paidAmountCop = order.total;
      order.codControl.remainingBalanceOnDeliveryCop = 0;
      if (order.codControl.codPaymentMode === "FULL_PREPAID") {
        order.codControl.confirmationStatus = "CONFIRMED_BY_CUSTOMER";
        order.codControl.confirmedAt = order.codControl.confirmedAt ?? nowIso;
        order.codControl.confirmedBy = order.codControl.confirmedBy ?? order.customerEmail;
        order.codControl.codDeliveryStatus = "READY_FOR_DISPATCH";
      } else {
        order.codControl.codDeliveryStatus = "COD_COLLECTION_CONFIRMED";
        order.codControl.carrierSettlementStatus =
          "COLLECTED_BY_CARRIER_SETTLEMENT_PENDING";
      }
    }
  }

  // Credit customer's confirmed order count & totalSpentCop upon authoritative payment confirmation
  // (for orders that were not already credited on COD_FULL_ON_DELIVERY creation)
  const wasFullCodImmediateCommit =
    order.paymentProvider === "CASH_ON_DELIVERY" &&
    (order.codControl?.codPaymentMode ?? "COD_FULL_ON_DELIVERY") === "COD_FULL_ON_DELIVERY";
  if (!wasFullCodImmediateCommit) {
    const cust = db.customers.find(
      (c) =>
        c.id === order.customerId ||
        c.email.toLowerCase() === order.customerEmail.toLowerCase(),
    );
    if (cust) {
      cust.totalOrders = (cust.totalOrders ?? 0) + 1;
      cust.totalSpentCop = (cust.totalSpentCop ?? 0) + (order.paidAmountCop ?? order.total);
      if (cust.totalOrders > 1 && !cust.tags.includes("Cliente Recurrente")) {
        cust.tags.push("Cliente Recurrente");
      }
      cust.updatedAt = nowIso;
    }
  }

  order.externalProviderRef = input.externalProviderRef ?? input.idempotencyKey;
  order.invoiceReference = order.invoiceReference ?? `FEV-2026-00${100 + db.orders.length}`;
  order.updatedAt = nowIso;

  const approvedExtId =
    input.externalProviderRef ?? input.idempotencyKey;
  const approvedCop = order.paidAmountCop ?? order.total;

  // Entrega 3.5 Row 1: If an earlier PaymentTransaction for this order/reference was finalized
  // with a DIFFERENT externalTransactionId (e.g. Attempt #1 DECLINED), preserve Attempt #1 intact
  // and insert Attempt #2 as a distinct PaymentTransaction record!
  const pendingOrMatchingTx = db.payments.find(
    (p) =>
      (p.orderId === order.id || p.reference === order.paymentTransactionRef) &&
      (!p.externalTransactionId || p.externalTransactionId === approvedExtId),
  );
  if (pendingOrMatchingTx) {
    const prevState = pendingOrMatchingTx.status;
    pendingOrMatchingTx.status = "APPROVED";
    pendingOrMatchingTx.settlementStatus = "AWAITING_WOMPI_PAYOUT";
    pendingOrMatchingTx.finalizedAt = nowIso;
    pendingOrMatchingTx.externalTransactionId = approvedExtId;
    pendingOrMatchingTx.errorMessage = null;
    pendingOrMatchingTx.updatedAt = nowIso;
    pendingOrMatchingTx.history.push({
      fromState: prevState,
      toState: "APPROVED",
      reason: `Pago aprobado y verificado por $${approvedCop.toLocaleString("es-CO")} COP`,
      actor: input.actor ?? "Pasarela de Pagos",
      externalTransactionId: approvedExtId,
      timestamp: nowIso,
    });
  } else {
    const wompiCfg = inspectWompiConfiguration({
      runtimeLiveAuthorized: db.wompiRuntimeAuth?.livePaymentsExplicitlyAuthorized,
    });
    const secondAttemptTx: PaymentTransaction = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      storeId: "samba_pet",
      orderId: order.id,
      orderNumber: order.orderNumber,
      reference: input.reference ?? order.paymentTransactionRef,
      provider: order.paymentProvider,
      environment: wompiCfg.environment,
      externalTransactionId: approvedExtId,
      paymentMethodType: order.paymentMethodLabel,
      amountCop: approvedCop,
      amountInCents: Math.round(approvedCop * 100),
      currencyCode: "COP",
      integritySignature: computeWompiIntegritySignature(
        input.reference ?? order.paymentTransactionRef,
        Math.round(approvedCop * 100),
        "COP",
      ),
      status: "APPROVED",
      settlementStatus: "AWAITING_WOMPI_PAYOUT",
      disbursementReference: null,
      settledAt: null,
      finalizedAt: nowIso,
      merchantId: process.env.WOMPI_MERCHANT_ID?.trim() || null,
      merchantLegalName: "SAMBA PET S.A.S.",
      history: [
        {
          fromState: "PENDING",
          toState: "APPROVED",
          reason: `Nuevo intento aprobado por $${approvedCop.toLocaleString("es-CO")} COP`,
          actor: input.actor ?? "Pasarela de Pagos",
          externalTransactionId: approvedExtId,
          timestamp: nowIso,
        },
      ],
      reconciliationAttempts: 0,
      lastReconciledAt: null,
      errorMessage: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.payments.unshift(secondAttemptTx);
  }

  // Entrega 5.2: Enqueue durable Web Push alert inside the same transaction (1 per authorized device via UNIQUE dedupeKey)
  if (
    order.paymentProvider === "WOMPI" ||
    order.paymentProvider === "MERCADO_PAGO" ||
    isShippingAdvanceConfirmation
  ) {
    enqueueConfirmedOrderPushAlertsInTx(db, {
      order,
      eventType: isShippingAdvanceConfirmation ? "COD_SHIPPING_ADVANCE" : "CONFIRMED_SALE",
      provider: order.paymentProvider === "MERCADO_PAGO" ? "MERCADO_PAGO" : "WOMPI",
      paymentMethodType: order.paymentMethodLabel,
      receivedAmountCop: approvedCop,
    });
  }

  // Cancel any pending abandoned-cart reminders for this customer upon confirmed payment
  markAbandonedCartConvertedInTx(db, {
    customerEmail: order.customerEmail,
    orderId: order.id,
    orderNumber: order.orderNumber,
    orderTotalCop: order.total,
  });

  order.timeline.push({
    id: `ev-${crypto.randomUUID().slice(0, 6)}`,
    type: "PAYMENT_CONFIRMED",
    title: `Pago aprobado (${order.paymentProvider})`,
    description: `Referencia ${input.idempotencyKey} verificada por $${order.total.toLocaleString("es-CO")} COP. Stock comprometido para despacho.`,
    actor: input.actor ?? "Pasarela de Pagos",
    createdAt: new Date().toISOString(),
  });

  outbox.emit("order.payment_updated", {
    orderId: order.id,
    orderNumber: order.orderNumber,
    paymentStatus: order.paymentStatus,
  });
  outbox.emit("inventory.updated", { orderNumber: order.orderNumber });

  outbox.notify({
    idempotencyKey: `notif-paid-${order.orderNumber}`,
    channel: "EMAIL",
    recipient: order.customerEmail,
    eventTrigger: "order.payment_updated",
    title: `Pago confirmado · Pedido ${order.orderNumber}`,
    body: `Hemos confirmado tu pago por $${order.total.toLocaleString("es-CO")} COP. Tu pedido está pasando a alistamiento.`,
  });

  // Dispatch real transactional order confirmation email asynchronously after transaction commit
  void sendOrderConfirmationEmail(order, {
    externalTransactionId: input.externalProviderRef,
  }).catch(() => undefined);

  outbox.audit({
    actorEmail: input.actor ?? "Pasarela de Pagos",
    actorRole: "SALES_MANAGER",
    action: "PAYMENT_CONFIRMED",
    entityType: "Order",
    entityId: order.id,
    summary: `Pago verificado (${input.idempotencyKey}) para ${order.orderNumber} por $${order.total.toLocaleString("es-CO")} COP (${order.paymentProvider}). Stock comprometido.`,
  });

  return { order, duplicateIgnored: false };
}

export async function confirmOrderPayment(input: {
  orderId: string;
  idempotencyKey: string;
  externalProviderRef?: string;
  amountInCents?: number | null;
  currency?: string | null;
  reference?: string | null;
  actor?: string;
}) {
  const res = await commerceDb.withTransaction((db, outbox) =>
    confirmOrderPaymentInternal(db, outbox, input),
  );
  // Entrega 5.2: Dispatch durable Web Push alerts AFTER transaction commit
  if (!res.duplicateIgnored) {
    await dispatchPendingAdminPushAlerts().catch(() => undefined);
  }
  return res;
}

/**
 * Cancels an order or processes a failed/expired payment, releasing any reserved/committed stock safely.
 */
export async function cancelOrderAndReleaseStock(input: {
  orderId: string;
  reason: string;
  actorEmail?: string;
  paymentFailureType?: "DECLINED" | "EXPIRED";
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const order = db.orders.find(
      (o) => o.id === input.orderId || o.orderNumber === input.orderId,
    );
    if (!order) {
      return {
        id: input.orderId,
        orderNumber: input.orderId,
        status: "cancelled",
      } as Order;
    }
    if (order.status === "cancelled") return order;
    if (order.fulfillmentStatus === "fulfilled" || order.fulfillmentStatus === "delivered") {
      throw new Error(
        "El pedido ya fue despachado físicamente. Usa el módulo de Devoluciones (RMA) para gestionar el retorno.",
      );
    }

    for (const alloc of order.allocations) {
      if (alloc.status === "RELEASED" || alloc.status === "FULFILLED") continue;
      const level =
        db.inventoryLevels.find(
          (l) =>
            (l.variantId === alloc.variantId ||
              l.sku.toUpperCase() === alloc.sku.toUpperCase()) &&
            l.warehouseId === alloc.warehouseId,
        ) ??
        db.inventoryLevels.find(
          (l) =>
            l.variantId === alloc.variantId ||
            l.sku.toUpperCase() === alloc.sku.toUpperCase(),
        );
      if (!level) {
        alloc.status = "RELEASED";
        continue;
      }

      const prevOnHand = level.onHand;
      const prevAvail = level.available;

      if (alloc.status === "RESERVED") {
        level.reserved = Math.max(0, level.reserved - alloc.quantity);
        level.available = Math.max(0, level.available + alloc.quantity);
      } else if (alloc.status === "COMMITTED") {
        level.committed = Math.max(0, level.committed - alloc.quantity);
        level.available = Math.max(0, level.available + alloc.quantity);
      }

      alloc.status = "RELEASED";
      recomputeAndValidateInventoryLevel(level, true);

      appendInventoryMovement(db, {
        productId: level.productId,
        variantId: level.variantId,
        sku: level.sku,
        warehouseId: level.warehouseId,
        previousOnHand: prevOnHand,
        newOnHand: level.onHand,
        previousAvailable: prevAvail,
        newAvailable: level.available,
        quantityDelta: alloc.quantity,
        category: "RESERVATION_RELEASE",
        reason: `Liberación de stock por cancelación de pedido ${order.orderNumber}: ${input.reason}`,
        relatedDocumentId: order.id,
        relatedDocumentRef: order.orderNumber,
        userResponsible: input.actorEmail ?? "admin@quavite.co",
      });
    }

    for (const res of db.reservations) {
      if (res.orderId === order.id && res.status === "ACTIVE") {
        res.status = "RELEASED";
      }
    }

    const nowIso = new Date().toISOString();
    order.status = "cancelled";
    order.fulfillmentStatus = "cancelled";
    order.fulfillmentLifecycleStatus = "CANCELLED";

    if (order.paymentStatus === "paid") {
      order.paymentStatus = "refunded";
      order.paymentLifecycleStatus = "REFUNDED";
    } else if (input.paymentFailureType === "EXPIRED") {
      order.paymentStatus = "expired";
      order.paymentLifecycleStatus = "EXPIRED";
    } else {
      order.paymentStatus = "failed";
      order.paymentLifecycleStatus = "DECLINED";
    }

    const paymentTx = db.payments.find(
      (p) => p.orderId === order.id || p.reference === order.paymentTransactionRef,
    );
    if (paymentTx) {
      const prevState = paymentTx.status;
      const targetState: PaymentLifecycleStatus = order.paymentLifecycleStatus;
      paymentTx.status = targetState;
      paymentTx.settlementStatus = "NOT_APPLICABLE";
      paymentTx.errorMessage = input.reason;
      paymentTx.updatedAt = nowIso;
      paymentTx.history.push({
        fromState: prevState,
        toState: targetState,
        reason: input.reason,
        actor: input.actorEmail ?? "Pasarela de Pagos",
        externalTransactionId: paymentTx.externalTransactionId,
        timestamp: nowIso,
      });
    }

    order.updatedAt = nowIso;
    order.timeline.push({
      id: `ev-${crypto.randomUUID().slice(0, 6)}`,
      type: "ORDER_CANCELLED",
      title:
        input.paymentFailureType === "EXPIRED"
          ? "Transacción expirada y stock liberado"
          : "Pedido cancelado y stock liberado",
      description: `Motivo: ${input.reason}`,
      actor: input.actorEmail ?? "admin@quavite.co",
      createdAt: nowIso,
    });

    outbox.emit("inventory.updated", { orderNumber: order.orderNumber, status: "cancelled" });
    return order;
  });
}

/**
 * Authoritative server-side payment event processor & reconciler.
 * Supports:
 *   CREATED -> PENDING -> APPROVED
 *   CREATED -> PENDING -> DECLINED
 *   CREATED -> PENDING -> EXPIRED
 */
export async function processAuthoritativePaymentTransition(input: {
  orderId?: string;
  reference?: string;
  idempotencyKey: string;
  externalTransactionId?: string;
  rawStatus: string;
  amountInCents?: number | null;
  currency?: string | null;
  merchantId?: string | null;
  providerEnvironment?: "PRODUCTION" | "SANDBOX" | "prod" | "test" | null;
  paymentMethodType?: string;
  provider?: "WOMPI" | "MERCADO_PAGO";
  actor?: string;
  isReconciliation?: boolean;
}) {
  const normalizedStatus = normalizeWompiStatus(input.rawStatus);

  // Locate order by orderId or by paymentTransactionRef
  const targetOrder = commerceDb.read((db) =>
    db.orders.find(
      (o) =>
        (input.orderId && o.id === input.orderId) ||
        (input.reference && o.paymentTransactionRef === input.reference),
    ),
  );

  if (!targetOrder) {
    if (normalizedStatus === "APPROVED") {
      const orphanCop =
        typeof input.amountInCents === "number" && input.amountInCents > 0
          ? Math.round(input.amountInCents / 100)
          : 0;
      const extMasked = input.externalTransactionId
        ? `${input.externalTransactionId.slice(0, 6)}***`
        : "desconocido";
      await commerceDb.withTransaction((db) => {
        if (!Array.isArray(db.paymentIncidents)) db.paymentIncidents = [];
        const alreadyLogged = db.paymentIncidents.some(
          (inc) =>
            inc.type === "UNMATCHED_EXTERNAL_PAYMENT" &&
            ((input.externalTransactionId &&
              inc.externalTransactionId === input.externalTransactionId) ||
              (input.reference && inc.reference === input.reference)),
        );
        if (!alreadyLogged) {
          const nowIso = new Date().toISOString();
          db.paymentIncidents.unshift({
            id: `pinc-${crypto.randomUUID().slice(0, 8)}`,
            storeId: "samba_pet",
            type: "UNMATCHED_EXTERNAL_PAYMENT",
            provider: input.provider ?? "WOMPI",
            environment: inspectWompiConfiguration().environment,
            externalTransactionId: input.externalTransactionId ?? null,
            reference: input.reference ?? null,
            orderId: null,
            orderNumber: null,
            amountCop: orphanCop,
            currencyCode: input.currency ?? "COP",
            blockDispatch: true,
            resolved: false,
            maskedSummary: `Pago externo aprobado sin borrador local unívoco (tx: ${extMasked}, ref: ${input.reference ?? "N/A"}, $${orphanCop.toLocaleString("es-CO")} COP). Despacho bloqueado hasta conciliación manual.`,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      });
    }
    throw new Error(
      `No se encontró ningún pedido asociado a la referencia '${input.reference ?? input.orderId ?? ""}'.`,
    );
  }

  // Always validate authoritative amount, currency, reference, merchantId, and environment before any state change
  const paramCheck = validateAuthoritativeOrderPayment({
    order: targetOrder,
    amountInCents: input.amountInCents === undefined ? null : input.amountInCents,
    currency: input.currency,
    reference: input.reference,
    merchantId: input.merchantId,
    providerEnvironment: input.providerEnvironment,
  });
  if (!paramCheck.valid) {
    const errMsg = paramCheck.error ?? "Parámetros de pago no coinciden con el pedido.";
    if (/aislamiento de entorno|otro comercio Wompi/i.test(errMsg)) {
      await commerceDb.withTransaction((db) => {
        if (!Array.isArray(db.paymentIncidents)) db.paymentIncidents = [];
        const nowIso = new Date().toISOString();
        db.paymentIncidents.unshift({
          id: `pinc-${crypto.randomUUID().slice(0, 8)}`,
          storeId: "samba_pet",
          type: "ENVIRONMENT_OR_MERCHANT_MISMATCH",
          provider: input.provider ?? "WOMPI",
          environment: inspectWompiConfiguration().environment,
          externalTransactionId: input.externalTransactionId ?? null,
          reference: input.reference ?? targetOrder.paymentTransactionRef,
          orderId: targetOrder.id,
          orderNumber: targetOrder.orderNumber,
          amountCop:
            typeof input.amountInCents === "number" ? Math.round(input.amountInCents / 100) : 0,
          currencyCode: input.currency ?? "COP",
          blockDispatch: true,
          resolved: false,
          maskedSummary: `Bloqueo por cruce de entorno o comercio en ${targetOrder.orderNumber}: ${errMsg}`,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      });
    }
    throw new Error(errMsg);
  }

  if (normalizedStatus === "APPROVED") {
    const res = await confirmOrderPayment({
      orderId: targetOrder.id,
      idempotencyKey: input.idempotencyKey,
      externalProviderRef: input.externalTransactionId ?? input.idempotencyKey,
      amountInCents: input.amountInCents,
      currency: input.currency,
      reference: input.reference ?? targetOrder.paymentTransactionRef,
      actor: input.actor ?? `Webhook ${input.provider ?? "WOMPI"}`,
    });

    if (input.isReconciliation) {
      await commerceDb.withTransaction((db) => {
        const tx = db.payments.find((p) => p.orderId === targetOrder.id);
        if (tx) {
          tx.reconciliationAttempts += 1;
          tx.lastReconciledAt = new Date().toISOString();
          if (input.paymentMethodType) tx.paymentMethodType = input.paymentMethodType;
        }
      });
    }

    return {
      order: res.order,
      duplicateIgnored: res.duplicateIgnored,
      paymentLifecycleStatus: "APPROVED" as PaymentLifecycleStatus,
    };
  }

  if (normalizedStatus === "CHARGEBACK") {
    const updated = await commerceDb.withTransaction((db, outbox) => {
      if (db.processedIdempotencyKeys.includes(input.idempotencyKey)) {
        return { ord: db.orders.find((o) => o.id === targetOrder.id)!, dup: true };
      }
      db.processedIdempotencyKeys.push(input.idempotencyKey);
      const ord = db.orders.find((o) => o.id === targetOrder.id)!;
      const nowIso = new Date().toISOString();
      ord.paymentStatus = "disputed";
      ord.paymentLifecycleStatus = "CHARGEBACK";
      if (ord.fulfillmentStatus === "unfulfilled" || ord.fulfillmentStatus === "processing") {
        ord.status = "on_hold";
      }
      if (!ord.tags.includes("CONTRACARGO")) ord.tags.push("CONTRACARGO");
      ord.updatedAt = nowIso;
      ord.timeline.push({
        id: `ev-${crypto.randomUUID().slice(0, 6)}`,
        type: "PAYMENT_CHARGEBACK",
        title: "⚠️ Contracargo reportado por pasarela",
        description: `Contracargo registrado para transacción ${input.externalTransactionId ?? ord.paymentTransactionRef}. Despacho bloqueado si aún no salió de bodega.`,
        actor: input.actor ?? "Webhook Pasarela",
        createdAt: nowIso,
      });
      const tx = db.payments.find(
        (p) =>
          p.orderId === ord.id &&
          (!input.externalTransactionId || p.externalTransactionId === input.externalTransactionId),
      );
      if (tx) {
        const prev = tx.status;
        tx.status = "CHARGEBACK";
        tx.updatedAt = nowIso;
        tx.history.push({
          fromState: prev,
          toState: "CHARGEBACK",
          reason: "Contracargo notificado por pasarela",
          actor: input.actor ?? "Webhook Pasarela",
          externalTransactionId: input.externalTransactionId ?? tx.externalTransactionId,
          timestamp: nowIso,
        });
      }
      if (!Array.isArray(db.paymentIncidents)) db.paymentIncidents = [];
      db.paymentIncidents.unshift({
        id: `pinc-${crypto.randomUUID().slice(0, 8)}`,
        storeId: "samba_pet",
        type: "CHARGEBACK_REPORTED",
        provider: input.provider ?? "WOMPI",
        environment: inspectWompiConfiguration().environment,
        externalTransactionId: input.externalTransactionId ?? null,
        reference: ord.paymentTransactionRef,
        orderId: ord.id,
        orderNumber: ord.orderNumber,
        amountCop: ord.paidAmountCop ?? ord.total,
        currencyCode: "COP",
        blockDispatch: true,
        resolved: false,
        maskedSummary: `Contracargo reportado en pedido ${ord.orderNumber}.`,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      outbox.audit({
        actorEmail: input.actor ?? "Webhook Pasarela",
        actorRole: "SALES_MANAGER",
        action: "PAYMENT_CHARGEBACK_RECORDED",
        entityType: "Order",
        entityId: ord.id,
        summary: `Contracargo registrado en pedido ${ord.orderNumber}.`,
      });
      return { ord, dup: false };
    });
    return {
      order: updated.ord,
      duplicateIgnored: updated.dup,
      paymentLifecycleStatus: "CHARGEBACK" as PaymentLifecycleStatus,
    };
  }

  if (
    normalizedStatus === "DECLINED" ||
    normalizedStatus === "EXPIRED" ||
    normalizedStatus === "VOIDED"
  ) {
    const alreadyProcessed = commerceDb.read((db) =>
      db.processedIdempotencyKeys.includes(input.idempotencyKey),
    );
    if (alreadyProcessed) {
      return {
        order: targetOrder,
        duplicateIgnored: true,
        paymentLifecycleStatus:
          targetOrder.paymentLifecycleStatus ?? normalizedStatus,
      };
    }

    // CRIT-02 & Entrega 3.5 Row 2: Never allow a late DECLINED / EXPIRED notification from an earlier
    // attempt to downgrade an order that already has an approved payment (`paid` or `partially_paid`)!
    // Still preserve the distinct failed attempt in `db.payments` if it carries a separate externalTransactionId.
    const isAlreadyConfirmed =
      targetOrder.paymentStatus === "paid" ||
      targetOrder.paymentLifecycleStatus === "APPROVED" ||
      targetOrder.paymentStatus === "partially_paid" ||
      targetOrder.paymentLifecycleStatus === "PARTIALLY_PAID" ||
      targetOrder.paymentStatus === "partially_refunded" ||
      targetOrder.paymentStatus === "refunded";

    if (
      isAlreadyConfirmed &&
      !(
        normalizedStatus === "VOIDED" &&
        input.externalTransactionId &&
        targetOrder.externalProviderRef === input.externalTransactionId
      )
    ) {
      await commerceDb.withTransaction((db) => {
        if (!db.processedIdempotencyKeys.includes(input.idempotencyKey)) {
          db.processedIdempotencyKeys.push(input.idempotencyKey);
        }
        if (
          input.externalTransactionId &&
          !db.payments.some((p) => p.externalTransactionId === input.externalTransactionId)
        ) {
          const nowIso = new Date().toISOString();
          const attemptCop =
            typeof input.amountInCents === "number"
              ? Math.round(input.amountInCents / 100)
              : targetOrder.total;
          db.payments.push({
            id: `pay-${crypto.randomUUID().slice(0, 8)}`,
            storeId: "samba_pet",
            orderId: targetOrder.id,
            orderNumber: targetOrder.orderNumber,
            reference: input.reference ?? targetOrder.paymentTransactionRef,
            provider: input.provider ?? (targetOrder.paymentProvider === "MERCADO_PAGO" ? "MERCADO_PAGO" : "WOMPI"),
            environment: inspectWompiConfiguration().environment,
            externalTransactionId: input.externalTransactionId,
            paymentMethodType: input.paymentMethodType ?? targetOrder.paymentMethodLabel,
            amountCop: attemptCop,
            amountInCents: Math.round(attemptCop * 100),
            currencyCode: "COP",
            integritySignature: "HISTORICAL_DECLINED_ATTEMPT",
            status: normalizedStatus,
            settlementStatus: "NOT_APPLICABLE",
            history: [
              {
                fromState: "PENDING",
                toState: normalizedStatus,
                reason: `Intento previo rechazado recibido fuera de orden (${input.rawStatus}); venta confirmada preservada.`,
                actor: input.actor ?? "Webhook Pasarela",
                externalTransactionId: input.externalTransactionId,
                timestamp: nowIso,
              },
            ],
            reconciliationAttempts: 1,
            lastReconciledAt: nowIso,
            errorMessage: `Intento ${normalizedStatus} fuera de orden`,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      });
      return {
        order: targetOrder,
        duplicateIgnored: true,
        paymentLifecycleStatus:
          targetOrder.paymentLifecycleStatus ??
          (targetOrder.paymentStatus === "partially_paid"
            ? "PARTIALLY_PAID"
            : "APPROVED"),
      };
    }

    await commerceDb.withTransaction((db) => {
      db.processedIdempotencyKeys.push(input.idempotencyKey);
      const nowIso = new Date().toISOString();
      const matchingOrEmptyTx = db.payments.find(
        (p) =>
          p.orderId === targetOrder.id &&
          (!p.externalTransactionId ||
            p.externalTransactionId === input.externalTransactionId),
      );
      if (matchingOrEmptyTx) {
        if (input.externalTransactionId) {
          matchingOrEmptyTx.externalTransactionId = input.externalTransactionId;
        }
        if (input.isReconciliation) {
          matchingOrEmptyTx.reconciliationAttempts += 1;
          matchingOrEmptyTx.lastReconciledAt = nowIso;
        }
      } else if (input.externalTransactionId) {
        const attemptCop =
          typeof input.amountInCents === "number"
            ? Math.round(input.amountInCents / 100)
            : targetOrder.total;
        db.payments.unshift({
          id: `pay-${crypto.randomUUID().slice(0, 8)}`,
          storeId: "samba_pet",
          orderId: targetOrder.id,
          orderNumber: targetOrder.orderNumber,
          reference: input.reference ?? targetOrder.paymentTransactionRef,
          provider: input.provider ?? (targetOrder.paymentProvider === "MERCADO_PAGO" ? "MERCADO_PAGO" : "WOMPI"),
          environment: inspectWompiConfiguration().environment,
          externalTransactionId: input.externalTransactionId,
          paymentMethodType: input.paymentMethodType ?? targetOrder.paymentMethodLabel,
          amountCop: attemptCop,
          amountInCents: Math.round(attemptCop * 100),
          currencyCode: "COP",
          integritySignature: "MULTI_ATTEMPT",
          status: normalizedStatus,
          settlementStatus: "NOT_APPLICABLE",
          history: [
            {
              fromState: "PENDING",
              toState: normalizedStatus,
              reason: `Intento ${normalizedStatus} (${input.rawStatus})`,
              actor: input.actor ?? "Webhook Pasarela",
              externalTransactionId: input.externalTransactionId,
              timestamp: nowIso,
            },
          ],
          reconciliationAttempts: input.isReconciliation ? 1 : 0,
          lastReconciledAt: input.isReconciliation ? nowIso : null,
          errorMessage: `Pago ${normalizedStatus}`,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    });

    const cancelled = await cancelOrderAndReleaseStock({
      orderId: targetOrder.id,
      reason:
        normalizedStatus === "VOIDED"
          ? `Transacción anulada (VOIDED) en pasarela (${input.rawStatus})`
          : normalizedStatus === "EXPIRED"
            ? `Transacción expirada en pasarela (${input.rawStatus})`
            : `Pago rechazado por pasarela (${input.rawStatus})`,
      actorEmail: input.actor ?? `Webhook ${input.provider ?? "WOMPI"}`,
      paymentFailureType: normalizedStatus === "EXPIRED" ? "EXPIRED" : "DECLINED",
    });

    if (normalizedStatus === "VOIDED") {
      await commerceDb.withTransaction((db) => {
        const ord = db.orders.find((o) => o.id === targetOrder.id);
        if (ord) {
          ord.paymentLifecycleStatus = "VOIDED";
        }
        const tx = db.payments.find(
          (p) =>
            p.orderId === targetOrder.id &&
            (!input.externalTransactionId ||
              p.externalTransactionId === input.externalTransactionId),
        );
        if (tx) {
          tx.status = "VOIDED";
        }
      });
    }

    const latestOrder = commerceDb.read(
      (db) => db.orders.find((o) => o.id === targetOrder.id) ?? cancelled,
    );
    return {
      order: latestOrder,
      duplicateIgnored: false,
      paymentLifecycleStatus: normalizedStatus,
    };
  }

  // PENDING state: record heartbeat/attempt without deducting or releasing stock.
  // CRIT-02: If the order is already paid or partially_paid, preserve its current lifecycle status.
  const updatedOrder = await commerceDb.withTransaction((db) => {
    const ord = db.orders.find((o) => o.id === targetOrder.id)!;
    const tx = db.payments.find((p) => p.orderId === ord.id);
    const nowIso = new Date().toISOString();
    if (tx) {
      if (input.externalTransactionId && !tx.externalTransactionId) {
        tx.externalTransactionId = input.externalTransactionId;
      }
      if (input.isReconciliation) {
        tx.reconciliationAttempts += 1;
        tx.lastReconciledAt = nowIso;
      }
      tx.updatedAt = nowIso;
    }
    return ord;
  });

  const preservedLifecycle: PaymentLifecycleStatus =
    updatedOrder.paymentStatus === "paid" ||
    updatedOrder.paymentLifecycleStatus === "APPROVED"
      ? "APPROVED"
      : updatedOrder.paymentStatus === "partially_paid" ||
          updatedOrder.paymentLifecycleStatus === "PARTIALLY_PAID"
        ? "PARTIALLY_PAID"
        : "PENDING";

  return {
    order: updatedOrder,
    duplicateIgnored: preservedLifecycle !== "PENDING",
    paymentLifecycleStatus: preservedLifecycle,
  };
}

/**
 * Verifies a transaction directly against Wompi's Official REST API (`/v1/transactions/{id}`
 * or `/v1/transactions?reference={ref}`) and synchronizes the order, payment, and inventory
 * state atomically.
 */
export async function verifyAndSyncTransactionFromWompiApi(input: {
  wompiTransactionId?: string;
  reference?: string;
  orderId?: string;
  actor?: string;
}) {
  const apiResult = input.wompiTransactionId
    ? await fetchWompiTransactionById(input.wompiTransactionId)
    : input.reference
      ? await fetchWompiTransactionsByReference(input.reference)
      : { ok: false, environment: "SANDBOX" as const, transaction: null, error: "Se requiere wompiTransactionId o reference." };

  if (!apiResult.ok || !apiResult.transaction) {
    return {
      ok: false as const,
      error: apiResult.error ?? "No se pudo verificar la transacción en Wompi API.",
    };
  }

  const tx = apiResult.transaction;
  const result = await processAuthoritativePaymentTransition({
    orderId: input.orderId,
    reference: tx.reference,
    idempotencyKey: `WOMPI-API-${tx.id}:${tx.status}`,
    externalTransactionId: tx.id,
    rawStatus: tx.status,
    amountInCents: typeof tx.amount_in_cents === "number" ? tx.amount_in_cents : null,
    currency: tx.currency,
    merchantId: tx.merchant?.id ? String(tx.merchant.id) : null,
    providerEnvironment: apiResult.environment,
    paymentMethodType: tx.payment_method_type,
    provider: "WOMPI",
    actor: input.actor ?? `Verificación Backend Wompi API (${apiResult.environment})`,
    isReconciliation: true,
  });

  // Update merchant and finalization metadata from Wompi's API response
  await commerceDb.withTransaction((db) => {
    const pRecord = db.payments.find(
      (p) => p.orderId === result.order.id || p.reference === tx.reference,
    );
    if (pRecord) {
      pRecord.environment = apiResult.environment;
      if (tx.finalized_at) pRecord.finalizedAt = tx.finalized_at;
      if (tx.merchant?.id) pRecord.merchantId = String(tx.merchant.id);
      if (tx.merchant?.legal_name || tx.merchant?.name) {
        pRecord.merchantLegalName = tx.merchant.legal_name ?? tx.merchant.name ?? null;
      }
      if (tx.payment_method_type) {
        pRecord.paymentMethodType = tx.payment_method_type;
      }
    }
  });

  return {
    ok: true as const,
    environment: apiResult.environment,
    wompiTransaction: tx,
    order: result.order,
    paymentLifecycleStatus: result.paymentLifecycleStatus,
    duplicateIgnored: result.duplicateIgnored,
  };
}

/**
 * Verifies a Mercado Pago payment ID (`payment_id` / `collection_id`) against
 * `GET https://api.mercadopago.com/v1/payments/{id}` and synchronizes the order.
 */
export async function verifyAndSyncTransactionFromMercadoPagoApi(input: {
  mpPaymentId: string;
  orderNumber?: string;
}) {
  const mpRes = await fetchMercadoPagoPaymentById(input.mpPaymentId);
  if (!mpRes.ok) {
    return { ok: false as const, error: mpRes.error };
  }

  // CRIT-01: Strictly bind Mercado Pago payment to its authoritative external_reference (`order.id` or `order.orderNumber`).
  // Never allow `|| (input.orderNumber && o.orderNumber === input.orderNumber)` to match a different unpaid order!
  const extRef = mpRes.externalReference?.trim();
  const reqOrderNum = input.orderNumber?.trim().toUpperCase();

  let targetOrder = commerceDb.read((db) => {
    if (extRef) {
      return db.orders.find(
        (o) =>
          o.id === extRef ||
          o.orderNumber.toUpperCase() === extRef.toUpperCase(),
      );
    }
    if (reqOrderNum) {
      return db.orders.find((o) => o.orderNumber.toUpperCase() === reqOrderNum);
    }
    return undefined;
  });

  // Fast path: if order is already synced with this exact Mercado Pago payment ID and approved/partially_paid, skip write
  if (
    targetOrder &&
    mpRes.status === "APPROVED" &&
    targetOrder.externalProviderRef === (mpRes.externalId ?? input.mpPaymentId) &&
    (targetOrder.paymentStatus === "paid" ||
      (targetOrder.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
        targetOrder.paymentStatus === "partially_paid"))
  ) {
    return {
      ok: true as const,
      order: targetOrder,
      paymentLifecycleStatus: targetOrder.paymentLifecycleStatus ?? ("APPROVED" as const),
    };
  }

  // Entrega 2 & 3.5 Row 5: Never discard valid orders <= $5.000 COP, and ONLY reconstruct an order
  // when complete, unambiguous local CheckoutDraftSnapshot evidence exists; otherwise record UNMATCHED_EXTERNAL_PAYMENT!
  if (!targetOrder && mpRes.metadata && typeof mpRes.metadata === "object") {
    const meta = mpRes.metadata;
    const metaOrderId = typeof meta.order_id === "string" ? meta.order_id : extRef;
    const metaOrderNum =
      typeof meta.order_number === "string" ? meta.order_number.toUpperCase() : reqOrderNum;
    const metaTotalCop =
      typeof meta.total_cop === "number"
        ? meta.total_cop
        : typeof mpRes.amountCop === "number"
          ? mpRes.amountCop
          : 0;
    const hasLocalDraftEvidence = commerceDb.read((db) =>
      Boolean(
        (metaOrderId && db.checkoutDrafts?.[metaOrderId]) ||
          (extRef && db.checkoutDrafts?.[extRef]),
      ),
    );
    if (metaOrderId && metaOrderNum && metaTotalCop > 0 && hasLocalDraftEvidence) {
      targetOrder = await commerceDb.withTransaction((db) => {
        const mpIdStr = String(mpRes.externalId ?? input.mpPaymentId).trim();
        const wasDeletedByAdmin = (db.auditLogs ?? []).some(
          (a) =>
            a.action === "ORDER_DELETED" &&
            (a.entityId === metaOrderId ||
              (metaOrderNum && a.summary.includes(metaOrderNum)) ||
              (mpIdStr && a.summary.includes(mpIdStr))),
        );
        if (wasDeletedByAdmin) return undefined;
        const existing = db.orders.find(
          (o) => o.id === metaOrderId || o.orderNumber.toUpperCase() === metaOrderNum,
        );
        if (existing) return existing;
        const custEmail =
          typeof meta.customer_email === "string"
            ? meta.customer_email.trim().toLowerCase()
            : "cliente@sambapet.co";
        const custName =
          typeof meta.customer_name === "string" ? meta.customer_name.trim() : "Cliente Samba Pet";
        const custPhone =
          typeof meta.customer_phone === "string" ? meta.customer_phone.trim() : "+57 3000000000";
        const custDoc =
          typeof meta.customer_document === "string" ? meta.customer_document.trim() : "CC 00000000";
        const trackTok =
          typeof meta.tracking_token === "string" && meta.tracking_token
            ? meta.tracking_token
            : signTrackingToken(metaOrderNum, custEmail);
        const payRef =
          typeof meta.payment_transaction_ref === "string" && meta.payment_transaction_ref
            ? meta.payment_transaction_ref
            : `MP-2026-${metaOrderId.slice(-6).toUpperCase()}`;
        const nowIso = new Date().toISOString();
        const orderCreatedIso =
          mpRes.dateCreated && !Number.isNaN(Date.parse(mpRes.dateCreated))
            ? new Date(mpRes.dateCreated).toISOString()
            : nowIso;

        const isCodShippingPrepaid = meta.cod_payment_mode === "COD_SHIPPING_PREPAID";
        const shippingCostCop =
          typeof meta.shipping_cost_cop === "number"
            ? meta.shipping_cost_cop
            : isCodShippingPrepaid
              ? (mpRes.amountCop ?? 12500)
              : 0;
        const discountCop = typeof meta.discount_cop === "number" ? meta.discount_cop : 0;
        const subtotalCop =
          typeof meta.subtotal_cop === "number"
            ? meta.subtotal_cop
            : isCodShippingPrepaid
              ? Math.max(0, metaTotalCop - shippingCostCop + discountCop)
              : metaTotalCop + discountCop;
        const amountDueNowCop =
          typeof meta.amount_due_now_cop === "number"
            ? meta.amount_due_now_cop
            : isCodShippingPrepaid
              ? shippingCostCop
              : metaTotalCop;
        const remainingBalanceCop =
          typeof meta.remaining_balance_cop === "number"
            ? meta.remaining_balance_cop
            : isCodShippingPrepaid
              ? Math.max(0, metaTotalCop - amountDueNowCop)
              : 0;
        const carrierCode =
          typeof meta.carrier_code === "string" &&
          (meta.carrier_code === "COORDINADORA" ||
            meta.carrier_code === "ENVIA" ||
            meta.carrier_code === "SERVIENTREGA" ||
            meta.carrier_code === "INTERRAPIDISIMO")
            ? meta.carrier_code
            : "COORDINADORA";

        const primarySku =
          typeof meta.primary_sku === "string" ? meta.primary_sku : "TEST-MP-1500";
        const matchedProduct = db.products.find((p) =>
          p.variants.some((v) => v.sku.toUpperCase() === primarySku.toUpperCase()),
        );
        const matchedVariant = matchedProduct?.variants.find(
          (v) => v.sku.toUpperCase() === primarySku.toUpperCase(),
        );
        const primaryQuantity =
          typeof meta.primary_quantity === "number" && meta.primary_quantity > 0
            ? meta.primary_quantity
            : 1;
        const lineSubtotalCop = Math.max(0, subtotalCop - discountCop);
        const unitPriceCop =
          typeof meta.primary_unit_price_cop === "number" && meta.primary_unit_price_cop > 0
            ? meta.primary_unit_price_cop
            : Math.round(lineSubtotalCop / primaryQuantity);

        const cityStr = typeof meta.city === "string" ? meta.city : "Bogotá D.C.";
        const deptStr = typeof meta.department === "string" ? meta.department : "Cundinamarca";
        const addrLine1 =
          typeof meta.address_line1 === "string" ? meta.address_line1 : "Colombia";

        // Ensure customer exists in db.customers so they appear in 5. Clientes in /admin
        let customer = db.customers.find((c) => c.email.toLowerCase() === custEmail);
        const addressObj: CustomerAddress = {
          id: `addr-mp-${metaOrderId.slice(-6)}`,
          label: "Dirección de Entrega",
          recipient: custName,
          phone: custPhone,
          addressLine1: addrLine1,
          city: cityStr,
          department: deptStr,
          country: "Colombia",
          isDefault: true,
        };
        if (!customer) {
          const [firstNamePart, ...lastNameParts] = custName.split(" ");
          const [docTypePart, ...docNumParts] = custDoc.split(" ");
          const newCustomer: CommerceDatabaseState["customers"][number] = {
            id: `cust-mp-${metaOrderId.slice(-6)}`,
            firstName: firstNamePart || "Cliente",
            lastName: lastNameParts.join(" ") || "Samba Pet",
            email: custEmail,
            phone: custPhone,
            documentType:
              docTypePart === "NIT" || docTypePart === "CE" || docTypePart === "Pasaporte"
                ? docTypePart
                : "CC",
            documentNumber: docNumParts.join(" ") || custDoc,
            companyName: null,
            isWholesale: false,
            marketingConsent: false,
            whatsappConsent: true,
            tags: ["Mercado Pago", "Cliente Verificado"],
            segments: [deptStr],
            internalNotes: null,
            totalOrders: 1,
            totalSpentCop: metaTotalCop,
            addresses: [addressObj],
            createdAt: orderCreatedIso,
            updatedAt: orderCreatedIso,
          };
          db.customers.unshift(newCustomer);
          customer = newCustomer;
        }
        const resolvedCustomerId = customer.id;

        const codControl: OrderCodControlInfo = {
          codPaymentMode: isCodShippingPrepaid ? "COD_SHIPPING_PREPAID" : "FULL_PREPAID",
          preferredCarrierCode: carrierCode,
          confirmationStatus: "AWAITING_CONFIRMATION",
          confirmationChannel: "WHATSAPP_MANUAL",
          confirmedAt: null,
          confirmedBy: null,
          shippingPrepaymentRequired: isCodShippingPrepaid,
          shippingPrepaidAmountCop: 0,
          shippingPrepaidAt: null,
          shippingPrepaidTransactionRef: null,
          amountDueNowCop,
          paidAmountCop: 0,
          remainingBalanceOnDeliveryCop: remainingBalanceCop,
          codDeliveryStatus: "AWAITING_SHIPPING_PAYMENT",
          carrierSettlementStatus: isCodShippingPrepaid ? "COLLECTION_PENDING" : "NOT_APPLICABLE",
          carrierSettlementRef: null,
          carrierSettledAt: null,
          outboundCarrierCostCop: shippingCostCop > 0 ? shippingCostCop : 12900,
          returnCarrierCostCop: 0,
          codCollectionFeeCop: isCodShippingPrepaid ? Math.round(remainingBalanceCop * 0.03) : 0,
          customerDeliveryHistory: {
            classification: "KNOWN_GOOD",
            previousDeliveredCount: 0,
            previousRefusedCount: 0,
            unresolvedIssuesCount: 0,
            carrierPortalProbabilityScore: null,
            reviewedByAdmin: false,
            reviewedByEmail: null,
            reviewedAt: null,
            reviewNotes: null,
          },
          returnRestockApproved: false,
          returnInspectedAt: null,
          advancePaymentRefundPolicyNote: null,
        };

        const reconstructed: Order = {
          id: metaOrderId,
          orderNumber: metaOrderNum,
          trackingToken: trackTok,
          source: "ONLINE",
          customerId: resolvedCustomerId,
          customerName: custName,
          customerEmail: custEmail,
          customerPhone: custPhone,
          customerDocument: custDoc,
          shippingAddress: addressObj,
          status: "pending_payment",
          paymentStatus: "pending",
          paymentLifecycleStatus: "PENDING",
          fulfillmentStatus: "unfulfilled",
          fulfillmentLifecycleStatus: "UNFULFILLED",
          currencyCode: "COP",
          subtotal: subtotalCop,
          discountTotal: discountCop,
          discountCode: null,
          taxTotal: Math.round(lineSubtotalCop - lineSubtotalCop / 1.19),
          shippingCost: shippingCostCop,
          internalCarrierCostCop: shippingCostCop > 0 ? shippingCostCop : 12900,
          total: metaTotalCop,
          amountDueNowCop,
          paidAmountCop: 0,
          refundedAmountCop: 0,
          remainingBalanceOnDeliveryCop: remainingBalanceCop,
          codControl,
          paymentProvider: "MERCADO_PAGO",
          paymentMethodLabel: isCodShippingPrepaid
            ? "Contra Entrega Coordinadora · Anticipo de Envío con Mercado Pago"
            : "Pago 100% Online Mercado Pago (Envío Gratis)",
          paymentTransactionRef: payRef,
          externalProviderRef: null,
          invoiceReference: null,
          notes: null,
          internalNotes: isCodShippingPrepaid
            ? `Transportadora: ${carrierCode} · ANTICIPO ENVÍO PAGADO CON MERCADO PAGO: $${amountDueNowCop.toLocaleString("es-CO")} COP · SALDO PRODUCTOS AL RECIBIR: $${remainingBalanceCop.toLocaleString("es-CO")} COP`
            : "Sincronizado directamente desde API Oficial Mercado Pago · ENVÍO GRATIS",
          tags: isCodShippingPrepaid
            ? ["Pago Contra Entrega", "Anticipo Envío Online + Productos al Recibir"]
            : ["Envío Gratis"],
          items: [
            {
              id: `oi-mp-${metaOrderId.slice(-6)}`,
              productId: matchedProduct?.id ?? "prod-test-1500",
              variantId: matchedVariant?.id ?? "var-test-1500",
              sku: matchedVariant?.sku ?? primarySku,
              productTitle:
                typeof meta.primary_title === "string"
                  ? meta.primary_title
                  : (matchedProduct?.title ?? "Producto para Perros Samba Pet"),
              variantTitle:
                typeof meta.primary_variant_title === "string"
                  ? meta.primary_variant_title
                  : (matchedVariant?.title ?? "Unidad Individual"),
              businessLineSnapshot:
                matchedProduct?.businessLine ?? "WATER_FILTERS",
              categorySnapshot: matchedProduct?.category ?? "Snacks y Galletas",
              presentationSnapshot:
                typeof meta.primary_variant_title === "string"
                  ? meta.primary_variant_title
                  : (matchedVariant?.title ?? "Unidad Individual"),
              stockUnitLabelSnapshot: matchedVariant?.stockUnitLabel ?? "unidad",
              unitsPerPackSnapshot: matchedVariant?.unitsPerPack ?? 1,
              imageUrl:
                matchedVariant?.imageUrl ??
                matchedProduct?.images[0]?.url ??
                "/images/products/IMG_7046.webp",
              quantity: primaryQuantity,
              fulfilledQuantity: 0,
              returnedQuantity: 0,
              unitCostSnapshot: matchedVariant?.purchaseCost ?? 500,
              costIncompleteSnapshot: false,
              unitPriceSnapshot: unitPriceCop,
              discountSnapshot: discountCop,
              allocatedShippingCop: shippingCostCop,
              allocatedPaymentFeeCop: 0,
              refundedAmountCop: 0,
              taxRateSnapshot: matchedProduct?.taxRatePercent ?? 19,
              lineTotal: lineSubtotalCop,
              isBundle: false,
            },
          ],
          allocations: [],
          timeline: [
            {
              id: `ev-mp-${metaOrderId.slice(-6)}`,
              type: "ORDER_CREATED",
              title: isCodShippingPrepaid
                ? "Pedido Contra Entrega con Anticipo de Envío creado"
                : "Pedido registrado con Mercado Pago",
              description: isCodShippingPrepaid
                ? `Pedido ${metaOrderNum}: Anticipo de envío: $${amountDueNowCop.toLocaleString("es-CO")} COP. Saldo productos a recaudar en entrega: $${remainingBalanceCop.toLocaleString("es-CO")} COP.`
                : `Pedido ${metaOrderNum} por $${metaTotalCop.toLocaleString("es-CO")} COP.`,
              actor: "Checkout SAMBA PET S.A.S.",
              createdAt: orderCreatedIso,
            },
          ],
          shipmentIds: [],
          returnIds: [],
          createdAt: orderCreatedIso,
          updatedAt: orderCreatedIso,
        };
        db.orders.unshift(reconstructed);
        return reconstructed;
      });
    }
  }

  if (!targetOrder) {
    if (mpRes.status === "APPROVED") {
      const mpIdStr = String(mpRes.externalId ?? input.mpPaymentId).trim();
      await commerceDb.withTransaction((db) => {
        if (!Array.isArray(db.paymentIncidents)) db.paymentIncidents = [];
        const exists = db.paymentIncidents.some(
          (i) => i.type === "UNMATCHED_EXTERNAL_PAYMENT" && i.externalTransactionId === mpIdStr,
        );
        if (!exists) {
          const nowIso = new Date().toISOString();
          db.paymentIncidents.unshift({
            id: `pinc-${crypto.randomUUID().slice(0, 8)}`,
            storeId: "samba_pet",
            type: "UNMATCHED_EXTERNAL_PAYMENT",
            provider: "MERCADO_PAGO",
            environment: inspectWompiConfiguration().environment,
            externalTransactionId: mpIdStr,
            reference: extRef ?? null,
            orderId: null,
            orderNumber: reqOrderNum ?? null,
            amountCop: Math.round(mpRes.amountCop ?? 0),
            currencyCode: mpRes.currency ?? "COP",
            blockDispatch: true,
            resolved: false,
            maskedSummary: `Pago Mercado Pago aprobado (${mpIdStr.slice(0, 6)}***) sin borrador local unívoco. Despacho bloqueado hasta conciliación manual.`,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      });
    }
    return { ok: false as const, error: "Pedido asociado a Mercado Pago no encontrado." };
  }

  if (reqOrderNum && targetOrder.orderNumber.toUpperCase() !== reqOrderNum) {
    return {
      ok: false as const,
      error: `Conflicto de integridad de pagos (CRIT-01): El pago de Mercado Pago '${input.mpPaymentId}' pertenece al pedido '${targetOrder.orderNumber}' y no puede aplicarse a '${input.orderNumber}'.`,
    };
  }

  const result = await processAuthoritativePaymentTransition({
    orderId: targetOrder.id,
    reference: targetOrder.paymentTransactionRef,
    idempotencyKey: `MP-API-${mpRes.externalId}:${mpRes.status}`,
    externalTransactionId: mpRes.externalId ?? input.mpPaymentId,
    rawStatus: mpRes.status,
    amountInCents:
      mpRes.amountCop !== null && Number.isFinite(mpRes.amountCop)
        ? Math.round(mpRes.amountCop * 100)
        : null,
    currency: mpRes.currency ?? "COP",
    paymentMethodType: mpRes.paymentMethodType ?? "MERCADO_PAGO",
    provider: "MERCADO_PAGO",
    actor: "Verificación Backend Mercado Pago API",
    isReconciliation: true,
  });

  return {
    ok: true as const,
    order: result.order,
    paymentLifecycleStatus: result.paymentLifecycleStatus,
  };
}

let lastMpGlobalSearchAtMs = 0;

/**
 * Queries Mercado Pago's live `/v1/payments/search` API to discover and synchronize:
 * 1) Any recent approved/pending VIDECOL orders created across serverless instances (even when Neon PostgreSQL is over quota), and
 * 2) Any local pending MERCADO_PAGO order by `external_reference`.
 */
export async function syncPendingMercadoPagoOrdersFromApi(options?: {
  force?: boolean;
}): Promise<number> {
  const mpAccessToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  if (!mpAccessToken) return 0;

  let syncedCount = 0;
  const nowMs = Date.now();
  const shouldRunGlobalSearch =
    Boolean(options?.force) || nowMs - lastMpGlobalSearchAtMs > 10_000;

  if (shouldRunGlobalSearch) {
    lastMpGlobalSearchAtMs = nowMs;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        "https://api.mercadopago.com/v1/payments/search?sort=date_created&criteria=desc&limit=25",
        {
          method: "GET",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${mpAccessToken}`,
          },
          cache: "no-store",
          signal: controller.signal,
        },
      );
      clearTimeout(timeoutId);

      if (res.ok) {
        const body = (await res.json()) as {
          results?: Array<{
            id?: number | string;
            status?: string;
            external_reference?: string | null;
            metadata?: Record<string, unknown> | null;
          }>;
        };

        for (const p of body.results ?? []) {
          if (!p.id) continue;
          const extRef =
            typeof p.external_reference === "string" ? p.external_reference.trim() : "";
          const metaOrderId =
            p.metadata && typeof p.metadata.order_id === "string"
              ? p.metadata.order_id.trim()
              : "";
          const metaOrderNum =
            p.metadata && typeof p.metadata.order_number === "string"
              ? p.metadata.order_number.trim().toUpperCase()
              : "";

          // Only import Samba Pet store orders (never discard valid orders <= $5.000 COP)
          const isSambaOrder =
            extRef.startsWith("ord-") ||
            extRef.toUpperCase().startsWith("ORD-") ||
            metaOrderId.startsWith("ord-") ||
            metaOrderNum.startsWith("ORD-");
          if (!isSambaOrder) continue;

          const paymentIdStr = String(p.id);
          const alreadySyncedOrDeleted = commerceDb.read((db) => {
            const wasDeleted = (db.auditLogs ?? []).some(
              (a) =>
                a.action === "ORDER_DELETED" &&
                (a.entityId === (metaOrderId || extRef) ||
                  (metaOrderNum && a.summary.includes(metaOrderNum)) ||
                  (paymentIdStr && a.summary.includes(paymentIdStr))),
            );
            if (wasDeleted) return true;
            return db.orders.some(
              (o) =>
                (o.id === (metaOrderId || extRef) ||
                  (metaOrderNum && o.orderNumber.toUpperCase() === metaOrderNum)) &&
                o.externalProviderRef === paymentIdStr &&
                (o.paymentStatus === "paid" || o.paymentStatus === "partially_paid"),
            );
          });
          if (alreadySyncedOrDeleted) continue;

          const syncRes = await verifyAndSyncTransactionFromMercadoPagoApi({
            mpPaymentId: paymentIdStr,
            orderNumber: metaOrderNum || undefined,
          });
          if (syncRes.ok) syncedCount += 1;
        }
      }
    } catch {
      // Ignore network/timeout errors
    }
  }

  const pendingMpOrders = commerceDb.read((db) =>
    db.orders.filter(
      (o) =>
        o.paymentProvider === "MERCADO_PAGO" &&
        o.paymentStatus === "pending" &&
        o.status !== "cancelled",
    ),
  );
  if (pendingMpOrders.length === 0) return syncedCount;

  for (const ord of pendingMpOrders) {
    try {
      const res = await fetchWithGatewayRetry(
        `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(ord.id)}&sort=date_created&criteria=desc`,
        {
          method: "GET",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${mpAccessToken}`,
          },
          cache: "no-store",
        },
      );
      if (!res.ok) continue;
      const body = (await res.json()) as {
        results?: Array<{ id?: number | string; status?: string }>;
      };
      const match = body.results?.find((p) => p.status === "approved") ?? body.results?.[0];
      if (match?.id) {
        const syncRes = await verifyAndSyncTransactionFromMercadoPagoApi({
          mpPaymentId: String(match.id),
          orderNumber: ord.orderNumber,
        });
        if (syncRes.ok) syncedCount += 1;
      }
    } catch {
      // Ignore network errors
    }
  }

  await commerceDb.withTransaction((db) => {
    const nowIso = new Date().toISOString();
    if (!db.gatewaySyncTelemetry) {
      db.gatewaySyncTelemetry = {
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
          supportsReferenceSearch: true,
        },
      };
    }
    db.gatewaySyncTelemetry.MERCADO_PAGO = {
      provider: "MERCADO_PAGO",
      lastSuccessAt: nowIso,
      lastAttemptAt: nowIso,
      lastCursorIso: nowIso,
      pendingCount: db.orders.filter(
        (o) =>
          o.paymentProvider === "MERCADO_PAGO" &&
          o.paymentStatus === "pending" &&
          o.status !== "cancelled",
      ).length,
      incidentsCount: (db.paymentIncidents ?? []).filter(
        (i) => i.provider === "MERCADO_PAGO" && !i.resolved,
      ).length,
      lastError: null,
      supportsReferenceSearch: true,
    };
  });

  return syncedCount;
}

/**
 * Entrega 3.4 Canal 3: Synchronizes pending Wompi orders in bounded overlapping batches
 * using `fetchWithGatewayRetry()`, advancing `lastCursorIso` ONLY when the batch completes
 * without error and keeping unresolved no-ID/no-private-key cases visible for reconciliation.
 */
export async function syncPendingWompiOrdersFromApi(options?: {
  batchLimit?: number;
  cursorIso?: string | null;
}): Promise<{
  syncedCount: number;
  examinedCount: number;
  batchFailed: boolean;
  nextCursorIso: string | null;
  error: string | null;
}> {
  const batchLimit = Math.max(1, Math.min(50, options?.batchLimit ?? 20));
  const hasPrivateKey = Boolean(process.env.WOMPI_PRIVATE_KEY?.trim());
  const attemptIso = new Date().toISOString();

  // Overlapping 10-minute lookback window from cursorIso so edge-of-window payments are never missed
  const cursorCutoffMs = options?.cursorIso
    ? Math.max(0, Date.parse(options.cursorIso) - 10 * 60 * 1000)
    : 0;

  const pendingWompiOrders = commerceDb.read((db) =>
    db.orders
      .filter((o) => {
        const isWompi =
          o.paymentProvider === "WOMPI" ||
          (o.paymentProvider === "CASH_ON_DELIVERY" &&
            o.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID");
        if (!isWompi) return false;
        if (o.paymentStatus !== "pending") return false;
        if (o.status === "cancelled") return false;
        if (cursorCutoffMs > 0 && Date.parse(o.updatedAt) < cursorCutoffMs) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))
      .slice(0, batchLimit),
  );

  let syncedCount = 0;
  let batchFailed = false;
  let lastBatchError: string | null = null;
  let maxProcessedUpdatedAtIso: string | null = options?.cursorIso ?? null;

  for (const ord of pendingWompiOrders) {
    if (!ord.externalProviderRef && !hasPrivateKey) {
      // Leave visible in pending reconciliation without failing the rest of the batch
      continue;
    }
    try {
      const res = await verifyAndSyncTransactionFromWompiApi({
        orderId: ord.id,
        wompiTransactionId: ord.externalProviderRef ?? undefined,
        reference: ord.paymentTransactionRef,
        actor: "Sincronización Automática Wompi API",
      });
      if (res.ok) {
        syncedCount += 1;
        maxProcessedUpdatedAtIso = ord.updatedAt;
      } else if (res.error && /HTTP 429|HTTP 5\d\d|Error de red/i.test(res.error)) {
        batchFailed = true;
        lastBatchError = res.error;
        break; // Do NOT advance cursor past a failed batch item
      }
    } catch (err) {
      batchFailed = true;
      lastBatchError = err instanceof Error ? err.message : "Error sincronizando lote Wompi.";
      break;
    }
  }

  const nextCursorIso = batchFailed
    ? (options?.cursorIso ?? null)
    : (maxProcessedUpdatedAtIso ?? attemptIso);

  await commerceDb.withTransaction((db) => {
    if (!db.gatewaySyncTelemetry) {
      db.gatewaySyncTelemetry = {
        WOMPI: {
          provider: "WOMPI",
          lastSuccessAt: null,
          lastAttemptAt: null,
          lastCursorIso: null,
          pendingCount: 0,
          incidentsCount: 0,
          lastError: null,
          supportsReferenceSearch: hasPrivateKey,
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
    }
    const prevWompi = db.gatewaySyncTelemetry.WOMPI;
    db.gatewaySyncTelemetry.WOMPI = {
      provider: "WOMPI",
      lastSuccessAt: batchFailed ? prevWompi.lastSuccessAt : attemptIso,
      lastAttemptAt: attemptIso,
      lastCursorIso: nextCursorIso,
      pendingCount: db.orders.filter(
        (o) =>
          o.paymentProvider === "WOMPI" &&
          o.paymentStatus === "pending" &&
          o.status !== "cancelled",
      ).length,
      incidentsCount: (db.paymentIncidents ?? []).filter(
        (i) => i.provider === "WOMPI" && !i.resolved,
      ).length,
      lastError: batchFailed ? lastBatchError : null,
      supportsReferenceSearch: hasPrivateKey,
    };
  });

  return {
    syncedCount,
    examinedCount: pendingWompiOrders.length,
    batchFailed,
    nextCursorIso,
    error: lastBatchError,
  };
}

/**
 * Records explicit merchant authorization (or revocation) for live real-money Wompi payments,
 * or marks an approved Wompi transaction as disbursed/settled to the merchant's bank account.
 */
export async function setMerchantLivePaymentsAuthorization(input: {
  authorized: boolean;
  actorEmail: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const nowIso = new Date().toISOString();
    db.wompiRuntimeAuth = {
      livePaymentsExplicitlyAuthorized: input.authorized,
      authorizedByEmail: input.actorEmail,
      authorizedAt: nowIso,
    };

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: "SUPER_ADMIN",
      action: input.authorized
        ? "WOMPI_LIVE_PAYMENTS_AUTHORIZED"
        : "WOMPI_LIVE_PAYMENTS_REVOKED",
      entityType: "WompiProductionGate",
      entityId: "wompi-live-gate",
      summary: input.authorized
        ? `El comercio autorizó explícitamente la activación de pagos reales en vivo con Wompi Producción (${input.actorEmail}).`
        : `El comercio revocó/pausó los pagos en vivo con Wompi Producción (${input.actorEmail}).`,
    });

    return db.wompiRuntimeAuth;
  });
}

export async function markPaymentDisbursedToBank(input: {
  paymentId: string;
  disbursementReference: string;
  actorEmail: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const tx = db.payments.find((p) => p.id === input.paymentId);
    if (!tx) throw new Error("Transacción no encontrada.");
    if (tx.status !== "APPROVED") {
      throw new Error("Solo las transacciones en estado APPROVED pueden marcarse como desembolsadas en banco.");
    }

    const nowIso = new Date().toISOString();
    tx.settlementStatus = "SETTLED_TO_MERCHANT_BANK";
    tx.disbursementReference = input.disbursementReference.trim() || `DESEMBOLSO-${Date.now()}`;
    tx.settledAt = nowIso;
    tx.updatedAt = nowIso;

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: "SUPER_ADMIN",
      action: "WOMPI_SETTLEMENT_CONFIRMED",
      entityType: "PaymentTransaction",
      entityId: tx.id,
      summary: `Desembolso bancario Wompi confirmado para ${tx.reference} (${tx.orderNumber}) por $${tx.amountCop.toLocaleString("es-CO")} COP. Ref desembolso: ${tx.disbursementReference}.`,
    });

    return tx;
  });
}
export async function recordWebhookEventLog(
  entry: Omit<WebhookEventLog, "id" | "receivedAt">,
): Promise<WebhookEventLog> {
  return commerceDb.withTransaction((db) => {
    const log: WebhookEventLog = {
      id: `whlog-${crypto.randomUUID().slice(0, 8)}`,
      receivedAt: new Date().toISOString(),
      ...entry,
    };
    db.webhookEvents.unshift(log);
    return log;
  });
}

/**
 * Transitions an order's fulfillment status through the complete operational lifecycle:
 * UNFULFILLED -> PROCESSING -> PACKED -> SHIPPED -> DELIVERED -> CANCELLED | RETURNED
 */
export async function updateOrderFulfillmentLifecycle(input: {
  orderId: string;
  fulfillmentLifecycleStatus: OrderFulfillmentLifecycleStatus;
  trackingNumber?: string;
  carrierCode?: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL";
  notes?: string;
  actorEmail: string;
  actorRole?: UserRole;
}): Promise<Order> {
  if (input.fulfillmentLifecycleStatus === "CANCELLED") {
    return cancelOrderAndReleaseStock({
      orderId: input.orderId,
      reason: input.notes ?? "Cancelado durante gestión de cumplimiento",
      actorEmail: input.actorEmail,
    });
  }

  if (input.fulfillmentLifecycleStatus === "SHIPPED") {
    const preCheckOrder = commerceDb.read((db) =>
      db.orders.find((o) => o.id === input.orderId),
    );
    if (!preCheckOrder) throw new Error("Pedido no encontrado.");
    if (preCheckOrder.status === "on_hold") {
      throw new Error(
        `No se puede despachar el pedido ${preCheckOrder.orderNumber}: se encuentra retenido (on_hold) por conflicto de stock o revisión manual.`,
      );
    }
    if (
      preCheckOrder.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
      (preCheckOrder.paidAmountCop ?? 0) <
        (preCheckOrder.amountDueNowCop ?? preCheckOrder.shippingCost)
    ) {
      throw new Error(
        `No se puede despachar ${preCheckOrder.orderNumber}: falta confirmar el pago anticipado del envío ($${preCheckOrder.shippingCost.toLocaleString("es-CO")} COP).`,
      );
    }
    if (
      preCheckOrder.paymentProvider !== "CASH_ON_DELIVERY" &&
      preCheckOrder.codControl?.codPaymentMode !== "COD_FULL_ON_DELIVERY" &&
      preCheckOrder.paymentStatus !== "paid" &&
      preCheckOrder.paymentStatus !== "partially_paid" &&
      preCheckOrder.paymentLifecycleStatus !== "APPROVED" &&
      preCheckOrder.paymentLifecycleStatus !== "PARTIALLY_PAID"
    ) {
      throw new Error(
        `No se puede avanzar el pedido ${preCheckOrder.orderNumber} a SHIPPED sin un pago confirmado.`,
      );
    }

    const hasShipments = commerceDb.read((db) =>
      db.shipments.some((s) => s.orderId === input.orderId),
    );
    if (!hasShipments) {
      await createShipmentForOrder({
        orderId: input.orderId,
        carrierCode: input.carrierCode ?? "COORDINADORA",
        trackingNumber: input.trackingNumber ?? null,
        internalNotes: input.notes,
        actorEmail: input.actorEmail,
      });
    }
  }

  return commerceDb.withTransaction((db, outbox) => {
    const order = db.orders.find((o) => o.id === input.orderId);
    if (!order) throw new Error("Pedido no encontrado.");
    if (
      order.status === "on_hold" &&
      (input.fulfillmentLifecycleStatus === "PACKED" ||
        input.fulfillmentLifecycleStatus === "SHIPPED" ||
        input.fulfillmentLifecycleStatus === "DELIVERED")
    ) {
      throw new Error(
        `No se puede avanzar el pedido ${order.orderNumber} a ${input.fulfillmentLifecycleStatus} mientras esté retenido (on_hold).`,
      );
    }

    if (
      (input.fulfillmentLifecycleStatus === "PACKED" ||
        input.fulfillmentLifecycleStatus === "SHIPPED" ||
        input.fulfillmentLifecycleStatus === "DELIVERED") &&
      order.paymentProvider !== "CASH_ON_DELIVERY" &&
      order.paymentStatus !== "paid" &&
      order.paymentStatus !== "partially_paid" &&
      order.paymentLifecycleStatus !== "APPROVED" &&
      order.paymentLifecycleStatus !== "PARTIALLY_PAID"
    ) {
      throw new Error(
        `No se puede avanzar el pedido ${order.orderNumber} a ${input.fulfillmentLifecycleStatus} sin un pago confirmado.`,
      );
    }

    // Requirement 6A & 6B: Dispatch gate for COD orders with shipping prepayment or confirmation requirements
    if (
      input.fulfillmentLifecycleStatus === "SHIPPED" &&
      order.codControl &&
      order.codControl.codPaymentMode !== "FULL_PREPAID"
    ) {
      if (
        order.codControl.shippingPrepaymentRequired &&
        order.codControl.shippingPrepaidAmountCop < order.shippingCost
      ) {
        throw new Error(
          `No se puede despachar ${order.orderNumber}: falta confirmar el pago anticipado del envío ($${order.shippingCost.toLocaleString("es-CO")} COP).`,
        );
      }
    }

    // When a Contra Entrega (or COD_SHIPPING_PREPAID) order is delivered, automatically confirm its remaining payment collection!
    if (
      input.fulfillmentLifecycleStatus === "DELIVERED" &&
      (order.paymentProvider === "CASH_ON_DELIVERY" ||
        order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" ||
        order.codControl?.codPaymentMode === "COD_FULL_ON_DELIVERY") &&
      order.paymentStatus !== "paid"
    ) {
      confirmOrderPaymentInternal(db, outbox, {
        orderId: order.id,
        idempotencyKey: `COD-COLLECTED-${order.paymentTransactionRef}`,
        externalProviderRef: `RECAUDO-COD-${order.orderNumber}`,
        amountInCents: Math.round(order.total * 100),
        currency: "COP",
        reference: order.paymentTransactionRef,
        actor: `Recaudo Contra Entrega (${input.actorEmail})`,
      });
    }

    const mapToLegacy: Record<OrderFulfillmentLifecycleStatus, FulfillmentStatus> = {
      UNFULFILLED: "unfulfilled",
      PROCESSING: "processing",
      PACKED: "packed",
      SHIPPED: "shipped",
      DELIVERED: "delivered",
      CANCELLED: "cancelled",
      RETURNED: "returned",
    };

    const nowIso = new Date().toISOString();
    const prevStatus =
      order.fulfillmentLifecycleStatus ??
      (order.fulfillmentStatus.toUpperCase() as OrderFulfillmentLifecycleStatus);
    order.fulfillmentLifecycleStatus = input.fulfillmentLifecycleStatus;
    order.fulfillmentStatus = mapToLegacy[input.fulfillmentLifecycleStatus];

    if (input.fulfillmentLifecycleStatus === "PROCESSING" || input.fulfillmentLifecycleStatus === "PACKED") {
      order.status = "processing";
    } else if (input.fulfillmentLifecycleStatus === "SHIPPED") {
      order.status = "fulfilled";
    } else if (input.fulfillmentLifecycleStatus === "DELIVERED") {
      order.status = "completed";
      for (const shp of db.shipments) {
        if (shp.orderId === order.id && shp.status !== "DELIVERED") {
          shp.status = "DELIVERED";
          shp.actualDeliveryAt = nowIso;
          shp.updatedAt = nowIso;
        }
      }
    }

    order.updatedAt = nowIso;
    order.timeline.push({
      id: `ev-${crypto.randomUUID().slice(0, 6)}`,
      type: `FULFILLMENT_${input.fulfillmentLifecycleStatus}`,
      title: `Estado de cumplimiento: ${input.fulfillmentLifecycleStatus}`,
      description:
        input.notes ??
        `Transición de cumplimiento ${prevStatus} → ${input.fulfillmentLifecycleStatus}.`,
      actor: input.actorEmail,
      createdAt: nowIso,
    });

    outbox.emit("order.fulfillment_updated", {
      orderId: order.id,
      orderNumber: order.orderNumber,
      fulfillmentStatus: order.fulfillmentStatus,
      fulfillmentLifecycleStatus: order.fulfillmentLifecycleStatus,
    });

    outbox.notify({
      idempotencyKey: `notif-fulfill-${order.orderNumber}-${input.fulfillmentLifecycleStatus}-${Date.now()}`,
      channel: "EMAIL",
      recipient: order.customerEmail,
      eventTrigger: "order.fulfillment_updated",
      title: `Actualización de tu pedido ${order.orderNumber}: ${input.fulfillmentLifecycleStatus}`,
      body: `Tu pedido ${order.orderNumber} ha avanzado al estado ${input.fulfillmentLifecycleStatus}.`,
    });

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole ?? "ADMIN",
      action: `ORDER_FULFILLMENT_${input.fulfillmentLifecycleStatus}`,
      entityType: "Order",
      entityId: order.id,
      summary: `Pedido ${order.orderNumber} actualizado de ${prevStatus} a ${input.fulfillmentLifecycleStatus}.`,
    });

    return order;
  });
}

function expireStaleReservationsInternal(
  db: CommerceDatabaseState,
  outbox: { emit: (event: RealtimeEventName, data: unknown) => void },
  nowMs = Date.now(),
): number {
  const now = nowMs;
  let expiredCount = 0;

  for (const res of db.reservations) {
    if (res.status === "ACTIVE" && Date.parse(res.expiresAt) <= now) {
      res.status = "EXPIRED";
      expiredCount += 1;

      const level = db.inventoryLevels.find(
        (l) => l.variantId === res.variantId && l.warehouseId === res.warehouseId,
      );
      if (level && level.reserved >= res.quantity) {
        const prevOnHand = level.onHand;
        const prevAvail = level.available;
        level.reserved -= res.quantity;
        level.available += res.quantity;
        recomputeAndValidateInventoryLevel(level);

        appendInventoryMovement(db, {
          productId: level.productId,
          variantId: level.variantId,
          sku: level.sku,
          warehouseId: level.warehouseId,
          previousOnHand: prevOnHand,
          newOnHand: level.onHand,
          previousAvailable: prevAvail,
          newAvailable: level.available,
          quantityDelta: res.quantity,
          category: "RESERVATION_RELEASE",
          reason: `Liberación automática por expiración de reserva (${res.id})`,
          relatedDocumentId: res.orderId,
          userResponsible: "Sistema (TTL Monitor)",
        });
      }

      if (res.orderId) {
        const ord = db.orders.find((o) => o.id === res.orderId);
        if (ord && ord.paymentStatus === "pending") {
          for (const alloc of ord.allocations) {
            if (alloc.variantId === res.variantId && alloc.status === "RESERVED") {
              alloc.status = "RELEASED";
            }
          }
        }
      }

      outbox.emit("inventory.reservation_expired", {
        reservationId: res.id,
        sku: res.sku,
        quantity: res.quantity,
      });
    }
  }

  return expiredCount;
}

export async function expireStaleReservations(nowMs = Date.now()) {
  return commerceDb.withTransaction((db, outbox) =>
    expireStaleReservationsInternal(db, outbox, nowMs),
  );
}

/**
 * Reconciles a direct bank/wallet transfer (`ONLINE_TRANSFER` / `MANUAL_TRANSFER` via Nequi,
 * Llave Bre-B, DaviPlata, or Bancolombia).
 * - Strictly enforces `assertPaymentReconciliationPermission` on the server.
 * - Records who confirmed the deposit, when, for what amount, and with what bank reference.
 * - If the bank movement reference was already applied to another order/payment OR if the
 *   confirmed amount differs from the expected order amount, places the order in `on_hold`
 *   ("En revisión") and keeps shipping guide / dispatch blocked.
 */
export async function reconcileManualTransferPayment(input: {
  orderId: string;
  confirmedAmountCop?: number;
  bankMovementReference?: string;
  session: AdminSession | null;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const order = db.orders.find((o) => o.id === input.orderId);
    if (!order) {
      throw new Error("Pedido no encontrado para conciliación de transferencia.");
    }
    const primaryWhId = order.allocations[0]?.warehouseId ?? null;
    const { session } = assertPaymentReconciliationPermission(
      input.session,
      db.customRoles,
      primaryWhId,
    );

    const isCodShippingPrepaidBalanceCollection =
      order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
      order.paymentStatus === "partially_paid";

    if (
      order.paymentProvider !== "MANUAL_TRANSFER" &&
      order.paymentProvider !== "CASH_ON_DELIVERY" &&
      !isCodShippingPrepaidBalanceCollection
    ) {
      throw new Error(
        `Integridad de Pagos: El pedido ${order.orderNumber} pertenece a la pasarela ${order.paymentProvider} y requiere verificación criptográfica de la pasarela.`,
      );
    }

    const nowIso = new Date().toISOString();
    const expectedCop = isCodShippingPrepaidBalanceCollection
      ? order.total
      : (order.amountDueNowCop ?? order.total);
    const actualAmountCop =
      input.confirmedAmountCop !== undefined
        ? Math.round(input.confirmedAmountCop)
        : expectedCop;
    const cleanBankRef =
      input.bankMovementReference?.trim() ||
      `ABONO-${order.transferChannel ?? "TRF"}-${order.orderNumber}`;

    const channelCode = resolveTransferChannelFromInput(
      order.transferChannel,
      order.paymentMethodLabel,
    );
    const channelMeta = VIDECOL_TRANSFER_CHANNELS[channelCode];

    // 1. Check if bankMovementReference was ALREADY applied to another order or approved payment
    const duplicateOrderRef = db.orders.find(
      (o) =>
        o.id !== order.id &&
        (o.externalProviderRef === cleanBankRef ||
          o.transferReconciliation?.bankMovementReference === cleanBankRef),
    );
    const duplicatePaymentRef = (db.payments ?? []).find(
      (p) =>
        p.orderId !== order.id &&
        p.status === "APPROVED" &&
        (p.externalTransactionId === cleanBankRef ||
          p.disbursementReference === cleanBankRef),
    );

    if (duplicateOrderRef || duplicatePaymentRef) {
      const reviewMsg = `Movimiento bancario ya aplicado: la referencia '${cleanBankRef}' ya fue utilizada en otro pedido (${duplicateOrderRef?.orderNumber ?? duplicatePaymentRef?.orderNumber ?? "previo"}). Pedido puesto en revisión.`;
      order.status = "on_hold";
      order.paymentStatus = "on_hold";
      order.paymentLifecycleStatus = "PENDING";
      if (!order.tags.includes("TRANSFER_RECONCILIATION_REVIEW")) {
        order.tags.push("TRANSFER_RECONCILIATION_REVIEW");
      }
      if (!order.tags.includes("DUPLICATE_BANK_REFERENCE")) {
        order.tags.push("DUPLICATE_BANK_REFERENCE");
      }
      order.transferReconciliation = {
        status: "ON_HOLD_REVIEW",
        channel: channelMeta.code,
        channelLabel: channelMeta.label,
        recipientName: channelMeta.recipientName,
        recipientNit: channelMeta.recipientNit,
        recipientAccountLabel: channelMeta.accountLabel,
        recipientAccountIdentifier: channelMeta.accountIdentifier,
        instructions: channelMeta.instructions,
        expectedAmountCop: expectedCop,
        confirmedAmountCop: actualAmountCop,
        bankMovementReference: cleanBankRef,
        confirmedByEmail: session.email,
        confirmedByRole: session.role,
        confirmedAt: nowIso,
        reviewReason: reviewMsg,
      };
      order.updatedAt = nowIso;
      order.timeline.push({
        id: `ev-${crypto.randomUUID().slice(0, 6)}`,
        type: "TRANSFER_RECONCILIATION_HOLD",
        title: "⚠️ Transferencia retenida en revisión (Referencia duplicada)",
        description: `${reviewMsg} · Verificado por: ${session.email}.`,
        actor: session.email,
        createdAt: nowIso,
      });
      outbox.audit({
        actorEmail: session.email,
        actorRole: session.role,
        action: "TRANSFER_RECONCILIATION_HOLD_DUPLICATE_REF",
        entityType: "Order",
        entityId: order.id,
        summary: reviewMsg,
      });
      return {
        order,
        reconciliationStatus: "ON_HOLD_REVIEW" as const,
        reviewReason: reviewMsg,
      };
    }

    // 2. Check if confirmedAmountCop differs from expectedCop
    if (actualAmountCop !== expectedCop || actualAmountCop <= 0) {
      const reviewMsg = `Diferencia de importe en conciliación (${channelMeta.label}): el pedido ${order.orderNumber} esperaba $${expectedCop.toLocaleString("es-CO")} COP pero se reportó un abono de $${actualAmountCop.toLocaleString("es-CO")} COP (Ref: ${cleanBankRef}). Pedido en revisión manual antes de despachar.`;
      order.status = "on_hold";
      order.paymentStatus = "on_hold";
      order.paymentLifecycleStatus = "PENDING";
      if (!order.tags.includes("TRANSFER_RECONCILIATION_REVIEW")) {
        order.tags.push("TRANSFER_RECONCILIATION_REVIEW");
      }
      if (!order.tags.includes("AMOUNT_MISMATCH_REVIEW")) {
        order.tags.push("AMOUNT_MISMATCH_REVIEW");
      }
      order.transferReconciliation = {
        status: "ON_HOLD_REVIEW",
        channel: channelMeta.code,
        channelLabel: channelMeta.label,
        recipientName: channelMeta.recipientName,
        recipientNit: channelMeta.recipientNit,
        recipientAccountLabel: channelMeta.accountLabel,
        recipientAccountIdentifier: channelMeta.accountIdentifier,
        instructions: channelMeta.instructions,
        expectedAmountCop: expectedCop,
        confirmedAmountCop: actualAmountCop,
        bankMovementReference: cleanBankRef,
        confirmedByEmail: session.email,
        confirmedByRole: session.role,
        confirmedAt: nowIso,
        reviewReason: reviewMsg,
      };
      order.updatedAt = nowIso;
      order.timeline.push({
        id: `ev-${crypto.randomUUID().slice(0, 6)}`,
        type: "TRANSFER_RECONCILIATION_HOLD",
        title: "⚠️ Transferencia retenida en revisión (Monto distinto)",
        description: `${reviewMsg} · Verificado por: ${session.email}.`,
        actor: session.email,
        createdAt: nowIso,
      });
      outbox.audit({
        actorEmail: session.email,
        actorRole: session.role,
        action: "TRANSFER_RECONCILIATION_HOLD_AMOUNT_MISMATCH",
        entityType: "Order",
        entityId: order.id,
        summary: reviewMsg,
      });
      return {
        order,
        reconciliationStatus: "ON_HOLD_REVIEW" as const,
        reviewReason: reviewMsg,
      };
    }

    // 3. Exact amount and unique reference -> Confirm payment & commit stock
    const confirmed = confirmOrderPaymentInternal(db, outbox, {
      orderId: order.id,
      idempotencyKey: `ADMIN-MANUAL-TRANSFER-${order.id}-${cleanBankRef}`,
      externalProviderRef: cleanBankRef,
      amountInCents: Math.round(actualAmountCop * 100),
      currency: order.currencyCode || "COP",
      reference: order.paymentTransactionRef,
      actor: `Conciliación ${channelMeta.label} (${session.email} · Ref: ${cleanBankRef})`,
    });

    confirmed.order.tags = confirmed.order.tags.filter(
      (t) =>
        t !== "Transferencia pendiente de verificación" &&
        t !== "TRANSFER_RECONCILIATION_REVIEW" &&
        t !== "AMOUNT_MISMATCH_REVIEW" &&
        t !== "DUPLICATE_BANK_REFERENCE",
    );
    if (!confirmed.order.tags.includes("Transferencia verificada")) {
      confirmed.order.tags.push("Transferencia verificada");
    }

    confirmed.order.transferReconciliation = {
      status: "VERIFIED_APPROVED",
      channel: channelMeta.code,
      channelLabel: channelMeta.label,
      recipientName: channelMeta.recipientName,
      recipientNit: channelMeta.recipientNit,
      recipientAccountLabel: channelMeta.accountLabel,
      recipientAccountIdentifier: channelMeta.accountIdentifier,
      instructions: channelMeta.instructions,
      expectedAmountCop: expectedCop,
      confirmedAmountCop: actualAmountCop,
      bankMovementReference: cleanBankRef,
      confirmedByEmail: session.email,
      confirmedByRole: session.role,
      confirmedAt: nowIso,
      reviewReason: null,
    };

    outbox.audit({
      actorEmail: session.email,
      actorRole: session.role,
      action: "TRANSFER_RECONCILIATION_CONFIRMED",
      entityType: "Order",
      entityId: confirmed.order.id,
      summary: `Abono por ${channelMeta.label} conciliado para ${confirmed.order.orderNumber} por $${actualAmountCop.toLocaleString("es-CO")} COP (Ref bancaria: ${cleanBankRef}) por ${session.email} (${session.role}) el ${nowIso}.`,
    });

    return {
      order: confirmed.order,
      reconciliationStatus: "VERIFIED_APPROVED" as const,
      reviewReason: null,
    };
  });
}

/**
 * 7. SHIPPING, FULFILLMENT & TRACKING ENGINE
 * Never fabricates carrier tracking numbers or GPS coordinates.
 */
export async function createShipmentForOrder(input: {
  orderId: string;
  warehouseId?: string;
  carrierCode: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL";
  carrierService?: string;
  trackingNumber?: string | null; // Must be supplied by real carrier or admin operator
  estimatedDeliveryAt?: string | null;
  shippingCostCop?: number;
  packageType?: "CAJA_ESTANDAR" | "CAJA_KIT_FAMILIAR" | "SOBRE_RECAMBIO";
  weightGrams?: number;
  internalNotes?: string;
  actorEmail?: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const order = db.orders.find((o) => o.id === input.orderId);
    if (!order) throw new Error("Pedido no encontrado.");
    if (order.status === "cancelled") {
      throw new Error("No se puede crear un envío para un pedido cancelado.");
    }
    if (order.status === "on_hold" || order.paidWithoutStock) {
      throw new Error(
        `No se puede crear un envío para el pedido ${order.orderNumber} porque se encuentra retenido (${order.paidWithoutStock ? "Pagado sin stock" : "on_hold"}) para resolución manual.`,
      );
    }

    const blockingIncident = (db.paymentIncidents ?? []).find(
      (inc) => inc.orderId === order.id && inc.blockDispatch && !inc.resolved,
    );
    if (blockingIncident) {
      throw new Error(
        `Despacho bloqueado para ${order.orderNumber} por incidencia financiera activa (${blockingIncident.type}): ${blockingIncident.maskedSummary}`,
      );
    }

    const cleanCandidateGuide = input.trackingNumber?.trim() || null;
    if (cleanCandidateGuide) {
      const duplicateGuide = db.shipments.find(
        (s) =>
          s.status !== "CANCELLED" &&
          s.orderId !== order.id &&
          s.carrierCode === input.carrierCode &&
          s.trackingNumber &&
          s.trackingNumber.trim().toUpperCase() === cleanCandidateGuide.toUpperCase(),
      );
      if (duplicateGuide) {
        throw new Error(
          `Conflicto de guía logística: La guía '${cleanCandidateGuide}' de ${input.carrierCode} ya está registrada en el pedido ${duplicateGuide.orderNumber} y no puede reutilizarse en otro pedido.`,
        );
      }
    }

    const codMode = order.codControl?.codPaymentMode;
    if (
      codMode === "COD_SHIPPING_PREPAID" &&
      (order.paidAmountCop ?? 0) < (order.amountDueNowCop ?? order.shippingCost)
    ) {
      throw new Error(
        `No se puede crear un envío para ${order.orderNumber}: falta confirmar el pago anticipado del flete ($${(order.amountDueNowCop ?? order.shippingCost).toLocaleString("es-CO")} COP).`,
      );
    }

    const isFullCod =
      codMode === "COD_FULL_ON_DELIVERY" ||
      (order.paymentProvider === "CASH_ON_DELIVERY" && codMode !== "COD_SHIPPING_PREPAID");
    if (
      !isFullCod &&
      order.paymentStatus !== "paid" &&
      order.paymentStatus !== "partially_paid" &&
      order.paymentLifecycleStatus !== "APPROVED" &&
      order.paymentLifecycleStatus !== "PARTIALLY_PAID"
    ) {
      throw new Error(
        `No se puede crear un envío para el pedido ${order.orderNumber} sin pago confirmado.`,
      );
    }

    const whId =
      input.warehouseId ??
      order.allocations[0]?.warehouseId ??
      db.warehouses[0]?.id ??
      "wh-bog-01";
    const warehouse = db.warehouses.find((w) => w.id === whId) ?? db.warehouses[0];
    const carrierInfo = COLOMBIAN_CARRIERS[input.carrierCode];

    // Deduct committed (or full-COD reserved) physical stock upon shipment dispatch
    for (const alloc of order.allocations) {
      if (alloc.status === "COMMITTED" || (isFullCod && alloc.status === "RESERVED")) {
        const level = db.inventoryLevels.find(
          (l) => l.variantId === alloc.variantId && l.warehouseId === alloc.warehouseId,
        );
        if (level) {
          const prevOnHand = level.onHand;
          const prevAvail = level.available;
          if (alloc.status === "COMMITTED" && level.committed >= alloc.quantity) {
            level.committed -= alloc.quantity;
          } else if (alloc.status === "RESERVED" && level.reserved >= alloc.quantity) {
            level.reserved -= alloc.quantity;
          }
          alloc.status = "FULFILLED";
          recomputeAndValidateInventoryLevel(level);

          appendInventoryMovement(db, {
            productId: level.productId,
            variantId: level.variantId,
            sku: level.sku,
            warehouseId: level.warehouseId,
            previousOnHand: prevOnHand,
            newOnHand: level.onHand,
            previousAvailable: prevAvail,
            newAvailable: level.available,
            quantityDelta: -alloc.quantity,
            category: "FULFILLMENT_DEDUCTION",
            reason: `Salida física de bodega para envío del pedido ${order.orderNumber}`,
            relatedDocumentId: order.id,
            relatedDocumentRef: order.orderNumber,
            userResponsible: input.actorEmail ?? "bodega@quavite.co",
          });
        }
      }
    }

    for (const item of order.items) {
      item.fulfilledQuantity = item.quantity;
    }

    const shipmentRef = nextSequenceRef(db, "SHP");
    const shipmentId = `shp-${crypto.randomUUID().slice(0, 8)}`;
    const cleanTracking = input.trackingNumber?.trim() || null;
    const trackingUrl = cleanTracking
      ? carrierInfo.officialTrackingUrl(cleanTracking)
      : null;

    const now = new Date().toISOString();
    const initialStatus: ShipmentStatus = cleanTracking
      ? "SHIPPING_LABEL_CREATED"
      : "PACKAGE_READY";

    const shipment: Shipment = {
      id: shipmentId,
      shipmentReference: shipmentRef,
      orderId: order.id,
      orderNumber: order.orderNumber,
      warehouseId: warehouse.id,
      warehouseName: warehouse.name,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      destinationCity: order.shippingAddress.city,
      destinationDepartment: order.shippingAddress.department,
      destinationAddress: order.shippingAddress.addressLine1,
      carrierCode: input.carrierCode,
      carrierName: carrierInfo.name,
      carrierService: input.carrierService?.trim() || carrierInfo.serviceDefault,
      externalCarrierShipmentId: carrierInfo.isApiConfigured ? `API-${shipmentRef}` : null,
      trackingNumber: cleanTracking,
      trackingUrl,
      shippingLabelUrl: `/api/v1/shipments/${shipmentId}/label`,
      status: initialStatus,
      dispatchedAt: cleanTracking ? now : null,
      estimatedDeliveryAt: input.estimatedDeliveryAt ?? null,
      actualDeliveryAt: null,
      shippingCost:
        input.shippingCostCop ??
        (order.paymentProvider !== "CASH_ON_DELIVERY" ? 0 : order.shippingCost),
      declaredValue: order.total,
      syncStatus: carrierInfo.isApiConfigured ? "ACTIVE_API" : "MANUAL_MODE",
      lastSyncedAt: now,
      proofOfDeliveryUrl: null,
      internalNotes: input.internalNotes ?? null,
      packages: [
        {
          id: `pkg-${crypto.randomUUID().slice(0, 6)}`,
          packageType: input.packageType ?? "CAJA_ESTANDAR",
          weightGrams: input.weightGrams ?? 650,
          dimensionsCm: { length: 20, width: 14, height: 16 },
          contents: order.items.map((i) => ({
            sku: i.sku,
            title: `${i.productTitle} (${i.variantTitle})`,
            quantity: i.quantity,
          })),
        },
      ],
      events: [
        {
          id: `tr-ev-${crypto.randomUUID().slice(0, 6)}`,
          externalEventId: `${shipmentRef}-READY`,
          normalizedStatus: initialStatus,
          rawCarrierStatus: initialStatus,
          title: cleanTracking
            ? `Guía ${carrierInfo.name} #${cleanTracking} registrada`
            : "Paquete alistado en bodega",
          description: cleanTracking
            ? `Despacho preparado desde ${warehouse.name} con transportadora ${carrierInfo.name}.`
            : `Paquete empacado en ${warehouse.name}, pendiente asignación de número de guía de transportadora.`,
          locationCity: warehouse.city,
          occurredAt: now,
          recordedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    db.shipments.unshift(shipment);
    order.shipmentIds.push(shipment.id);
    order.fulfillmentStatus = "fulfilled";
    order.fulfillmentLifecycleStatus = "SHIPPED";
    order.status = "fulfilled";
    order.updatedAt = now;

    order.timeline.push({
      id: `ev-${crypto.randomUUID().slice(0, 6)}`,
      type: "SHIPMENT_CREATED",
      title: `Envío ${shipmentRef} generado (${carrierInfo.name})`,
      description: cleanTracking
        ? `Guía oficial #${cleanTracking} asignada.`
        : `Alistamiento completado en ${warehouse.name}.`,
      actor: input.actorEmail ?? "bodega@quavite.co",
      createdAt: now,
    });

    outbox.emit("shipment.created", {
      shipmentId: shipment.id,
      shipmentReference: shipment.shipmentReference,
      orderNumber: order.orderNumber,
      trackingNumber: shipment.trackingNumber,
    });
    outbox.emit("order.fulfillment_updated", {
      orderId: order.id,
      orderNumber: order.orderNumber,
      fulfillmentStatus: order.fulfillmentStatus,
    });

    if (cleanTracking) {
      outbox.notify({
        idempotencyKey: `notif-shp-${shipment.shipmentReference}`,
        recipient: order.customerEmail,
        eventTrigger: "shipment.created",
        title: `Tu pedido ${order.orderNumber} va en camino (${carrierInfo.name})`,
        body: `Guía de rastreo #${cleanTracking}. Sigue tu envío en tiempo real en /rastrear.`,
      });
    }

    return shipment;
  });
}

/**
 * Entrega 3.5: Updates an existing shipment's carrier tracking number without re-deducting inventory,
 * while enforcing unique (carrierCode, trackingNumber) across distinct orders.
 */
export async function updateShipmentTrackingGuide(input: {
  shipmentId: string;
  trackingNumber: string;
  carrierCode?: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL";
  actorEmail?: string;
}): Promise<Shipment> {
  const cleanGuide = input.trackingNumber.trim();
  if (!cleanGuide) {
    throw new Error("El número de guía no puede estar vacío.");
  }
  return commerceDb.withTransaction((db, outbox) => {
    const shp = db.shipments.find((s) => s.id === input.shipmentId);
    if (!shp) throw new Error("Envío no encontrado.");
    const nextCarrier = input.carrierCode ?? shp.carrierCode;

    const duplicate = db.shipments.find(
      (s) =>
        s.id !== shp.id &&
        s.status !== "CANCELLED" &&
        s.orderId !== shp.orderId &&
        s.carrierCode === nextCarrier &&
        s.trackingNumber &&
        s.trackingNumber.trim().toUpperCase() === cleanGuide.toUpperCase(),
    );
    if (duplicate) {
      throw new Error(
        `Conflicto de guía logística: La guía '${cleanGuide}' de ${nextCarrier} ya pertenece al pedido ${duplicate.orderNumber}.`,
      );
    }

    const carrierInfo = COLOMBIAN_CARRIERS[nextCarrier];
    shp.carrierCode = nextCarrier;
    shp.carrierName = carrierInfo.name;
    shp.trackingNumber = cleanGuide;
    shp.trackingUrl = carrierInfo.officialTrackingUrl(cleanGuide);
    if (shp.status === "PACKAGE_READY") {
      shp.status = "SHIPPING_LABEL_CREATED";
    }
    shp.dispatchedAt = shp.dispatchedAt ?? new Date().toISOString();
    shp.updatedAt = new Date().toISOString();

    outbox.audit({
      actorEmail: input.actorEmail ?? "bodega@sambapet.co",
      actorRole: "INVENTORY_MANAGER",
      action: "SHIPMENT_GUIDE_UPDATED",
      entityType: "Shipment",
      entityId: shp.id,
      summary: `Guía de envío ${shp.shipmentReference} (${shp.orderNumber}) actualizada a #${cleanGuide} (${carrierInfo.name}) sin descontar inventario nuevamente.`,
    });

    return shp;
  });
}

/**
 * Registers an authentic carrier or operational tracking event on a shipment.
 * Protects against duplicate events (`externalEventId`) and handles out-of-order
 * timestamps by sorting the timeline chronologically and only advancing current
 * shipment status to the latest chronological event.
 */
export async function registerShipmentTrackingEvent(input: {
  shipmentId: string;
  externalEventId?: string;
  rawCarrierStatus: string;
  normalizedStatus?: ShipmentStatus;
  title: string;
  description: string;
  locationCity?: string | null;
  occurredAt?: string;
  trackingNumber?: string;
  estimatedDeliveryAt?: string;
  actorEmail?: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const shipment = db.shipments.find((s) => s.id === input.shipmentId);
    if (!shipment) throw new Error("Envío no encontrado.");

    if (input.trackingNumber !== undefined && input.trackingNumber.trim()) {
      shipment.trackingNumber = input.trackingNumber.trim();
      const carrierInfo = COLOMBIAN_CARRIERS[shipment.carrierCode];
      shipment.trackingUrl = carrierInfo.officialTrackingUrl(shipment.trackingNumber);
    }

    if (input.estimatedDeliveryAt !== undefined) {
      shipment.estimatedDeliveryAt = input.estimatedDeliveryAt || null;
    }

    const occurredAt = input.occurredAt ?? new Date().toISOString();
    const normalized =
      input.normalizedStatus ?? normalizeCarrierStatus(input.rawCarrierStatus);
    const extId =
      input.externalEventId ??
      `${shipment.shipmentReference}-${normalized}-${occurredAt}`;

    // Duplicate event protection
    if (shipment.events.some((e) => e.externalEventId === extId)) {
      return { shipment, duplicateIgnored: true };
    }

    shipment.events.push({
      id: `tr-ev-${crypto.randomUUID().slice(0, 6)}`,
      externalEventId: extId,
      normalizedStatus: normalized,
      rawCarrierStatus: input.rawCarrierStatus,
      title: input.title.trim(),
      description: input.description.trim(),
      locationCity: input.locationCity ?? null,
      occurredAt,
      recordedAt: new Date().toISOString(),
    });

    // Out-of-order protection: keep the initial creation event at index 0, and sort all
    // subsequent carrier tracking events chronologically by occurredAt
    const [initialCreationEvent, ...carrierEvents] = shipment.events;
    carrierEvents.sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
    shipment.events = initialCreationEvent
      ? [initialCreationEvent, ...carrierEvents]
      : carrierEvents;

    const latestEvent = shipment.events[shipment.events.length - 1];
    if (latestEvent) {
      shipment.status = latestEvent.normalizedStatus;
      if (latestEvent.normalizedStatus === "DELIVERED" && !shipment.actualDeliveryAt) {
        shipment.actualDeliveryAt = latestEvent.occurredAt;
      }
    }

    shipment.lastSyncedAt = new Date().toISOString();
    shipment.updatedAt = new Date().toISOString();

    const order = db.orders.find((o) => o.id === shipment.orderId);
    if (order && shipment.status === "DELIVERED") {
      if (order.paymentProvider === "CASH_ON_DELIVERY" && order.paymentStatus !== "paid") {
        confirmOrderPaymentInternal(db, outbox, {
          orderId: order.id,
          idempotencyKey: `COD-DELIVERED-${order.paymentTransactionRef}`,
          externalProviderRef: `RECAUDO-${shipment.carrierCode}-${shipment.trackingNumber ?? shipment.shipmentReference}`,
          amountInCents: Math.round(order.total * 100),
          currency: "COP",
          reference: order.paymentTransactionRef,
          actor: `Recaudo Transportadora ${shipment.carrierName}`,
        });
      }
      order.status = "completed";
      order.fulfillmentStatus = "delivered";
      order.fulfillmentLifecycleStatus = "DELIVERED";
      order.updatedAt = new Date().toISOString();
    }

    if (shipment.status === "DELIVERED") {
      outbox.emit("shipment.delivered", {
        shipmentReference: shipment.shipmentReference,
        orderNumber: shipment.orderNumber,
      });
    } else if (
      shipment.status === "DELIVERY_EXCEPTION" ||
      shipment.status === "DELAYED" ||
      shipment.status === "INCORRECT_ADDRESS" ||
      shipment.status === "FAILED_DELIVERY_ATTEMPT"
    ) {
      outbox.emit("shipment.exception", {
        shipmentReference: shipment.shipmentReference,
        status: shipment.status,
        title: input.title,
      });
      outbox.notify({
        idempotencyKey: `exc-${extId}`,
        recipient: "logistica@quavite.co",
        eventTrigger: "shipment.exception",
        title: `Novedad Logística en ${shipment.shipmentReference}`,
        body: `${input.title}: ${input.description} (Pedido ${shipment.orderNumber}).`,
      });
    } else {
      outbox.emit("shipment.tracking_updated", {
        shipmentReference: shipment.shipmentReference,
        status: shipment.status,
      });
    }

    return { shipment, duplicateIgnored: false };
  });
}

/**
 * 8. SECURE PUBLIC TRACKING LOOKUP (/rastrear)
 * Never exposes private customer data based solely on a predictable order number.
 * Requires either:
 *   - Valid cryptographic signed `token`
 *   - Or matching customer email / last 4+ digits of phone number
 */
export function lookupPublicOrderTracking(input: {
  orderNumberOrGuide: string;
  verification?: string; // signed token or carrier guide verification
  token?: string;
}) {
  return commerceDb.read((db) => {
    const q = input.orderNumberOrGuide.trim().toUpperCase();
    if (!q) {
      return {
        ok: false as const,
        error: "Ingresa tu número de pedido (ej. ORD-2026-000001) o número de guía.",
      };
    }

    const unifiedAuthError =
      "No pudimos verificar el acceso al pedido con los datos proporcionados. Utiliza el enlace seguro con token enviado a tu correo de confirmación.";

    const shipmentByGuide = db.shipments.find(
      (s) =>
        (s.trackingNumber && s.trackingNumber.toUpperCase() === q) ||
        s.shipmentReference.toUpperCase() === q,
    );

    const paymentByExternalId = db.payments.find(
      (p) =>
        (p.externalTransactionId && p.externalTransactionId.toUpperCase() === q) ||
        p.reference.toUpperCase() === q,
    );

    const order =
      db.orders.find(
        (o) =>
          o.orderNumber.toUpperCase() === q ||
          (o.externalProviderRef && o.externalProviderRef.toUpperCase() === q) ||
          o.paymentTransactionRef.toUpperCase() === q,
      ) ??
      (paymentByExternalId
        ? db.orders.find((o) => o.id === paymentByExternalId.orderId)
        : undefined) ??
      (shipmentByGuide
        ? db.orders.find((o) => o.id === shipmentByGuide.orderId)
        : undefined);

    if (!order) {
      return {
        ok: false as const,
        error: unifiedAuthError,
      };
    }

    const providedToken = (input.token ?? "").trim();
    const verif = (input.verification ?? "").trim();

    // Proof of access to the specific order requires its cryptographic trackingToken
    // (passed either in `token` or in `verification`), or querying by a non-sequential
    // carrier tracking number (`shipmentByGuide.trackingNumber === q`) combined with the customer's full 10-digit phone or email.
    const tokenValid =
      verifyOrderTrackingTokenMatch({
        orderNumber: order.orderNumber,
        customerEmail: order.customerEmail,
        storedTrackingToken: order.trackingToken,
        providedToken,
      }) ||
      verifyOrderTrackingTokenMatch({
        orderNumber: order.orderNumber,
        customerEmail: order.customerEmail,
        storedTrackingToken: order.trackingToken,
        providedToken: verif,
      });

    const isHighEntropyCarrierGuideLookup =
      Boolean(shipmentByGuide?.trackingNumber) &&
      shipmentByGuide!.trackingNumber!.toUpperCase() === q;
    const cleanPhoneOrder = order.customerPhone.replace(/\D+/g, "").slice(-10);
    const cleanPhoneInput = verif.replace(/\D+/g, "").slice(-10);
    const guideVerifiedMatch =
      isHighEntropyCarrierGuideLookup &&
      ((verif.length > 3 && order.customerEmail.toLowerCase() === verif.toLowerCase()) ||
        (cleanPhoneInput.length === 10 && cleanPhoneOrder === cleanPhoneInput));

    if (!tokenValid && !guideVerifiedMatch) {
      return {
        ok: false as const,
        error: unifiedAuthError,
      };
    }

    const orderShipments = db.shipments.filter((s) => s.orderId === order.id);

    // Mask sensitive address details while keeping city, department and masked recipient name
    return {
      ok: true as const,
      tracking: {
        orderNumber: order.orderNumber,
        orderStatus: order.status,
        paymentStatus: order.paymentStatus,
        paymentProvider: order.paymentProvider,
        fulfillmentStatus: order.fulfillmentStatus,
        createdAt: order.createdAt,
        customerFirstName: order.customerName.split(" ")[0] ?? "Cliente",
        destinationCity: order.shippingAddress.city,
        destinationDepartment: order.shippingAddress.department,
        maskedAddress: `${order.shippingAddress.addressLine1.slice(0, 14)}••• (${order.shippingAddress.neighborhood ?? order.shippingAddress.city})`,
        subtotalCop: order.subtotal,
        discountTotalCop: order.discountTotal,
        shippingCostCop: order.shippingCost,
        totalCop: order.total,
        amountDueNowCop: order.amountDueNowCop ?? order.total,
        paidAmountCop: order.paidAmountCop ?? (order.paymentStatus === "paid" ? order.total : 0),
        remainingBalanceOnDeliveryCop: order.remainingBalanceOnDeliveryCop ?? 0,
        codPaymentMode: order.codControl?.codPaymentMode ?? "FULL_PREPAID",
        codDeliveryStatus: order.codControl?.codDeliveryStatus ?? null,
        reservationExpiresAt: order.reservationExpiresAt ?? null,
        transferChannel: order.transferChannel ?? order.transferReconciliation?.channel ?? null,
        transferReconciliation: order.transferReconciliation ?? null,
        items: order.items.map((i) => {
          const matchedProd = db.products.find(
            (p) =>
              p.id === i.productId ||
              p.variants.some((v) => v.id === i.variantId || v.sku === i.sku),
          );
          const matchedVar =
            matchedProd?.variants.find(
              (v) => v.id === i.variantId || v.sku === i.sku,
            ) ?? matchedProd?.variants[0];
          const currentPrice =
            matchedVar?.promotionalPrice ??
            matchedVar?.sellingPrice ??
            i.unitPriceSnapshot;
          return {
            variantId: matchedVar?.id ?? i.variantId,
            productHandle: matchedProd?.handle ?? "galletas-de-higado-samba-pet",
            sku: i.sku,
            title: i.productTitle,
            variantTitle: i.variantTitle,
            quantity: i.quantity,
            imageUrl: i.imageUrl || matchedVar?.imageUrl || matchedProd?.images[0]?.url || "/images/products/liver-biscuits-1.webp",
            historicalUnitPriceCop: i.unitPriceSnapshot,
            currentUnitPriceCop: currentPrice,
          };
        }),
        shipments: orderShipments.map((s) => ({
          shipmentReference: s.shipmentReference,
          carrierCode: s.carrierCode,
          carrierName: s.carrierName,
          carrierService: s.carrierService,
          trackingNumber: s.trackingNumber,
          trackingUrl: s.trackingUrl,
          status: s.status,
          dispatchedAt: s.dispatchedAt,
          estimatedDeliveryAt: s.estimatedDeliveryAt,
          actualDeliveryAt: s.actualDeliveryAt,
          lastSyncedAt: s.lastSyncedAt,
          syncStatus: s.syncStatus,
          packages: s.packages,
          events: s.events,
        })),
      },
    };
  });
}

/**
 * 9. RETURNS (RMA), INSPECTION, GATEWAY REFUND CAP & SAFE RESTOCKING
 * - Never automatically returns damaged or used water filter cartridges to available stock.
 * - CRIT-03: Computes the authoritative maximum refundable amount via payment gateway:
 *     maxGatewayRefundableCop = max(0, order.paidAmountCop - priorCompletedRefundsCop)
 *   For a COD_SHIPPING_PREPAID order ($300,000 merchandise + $15,000 prepaid freight) while
 *   merchandise is still pending collection on delivery (`paidAmountCop = 15000`), the maximum
 *   refundable by the gateway is strictly the $15,000 advance actually received minus any
 *   previous completed refunds, while the carrier guide continues to collect $300,000.
 */
export function getMaxGatewayRefundableAmountCop(
  db: CommerceDatabaseState,
  order: Order,
  excludeReturnId?: string,
): number {
  const actuallyPaidOnlineCop = Math.max(
    0,
    Math.round(
      order.paidAmountCop !== undefined
        ? order.paidAmountCop
        : order.paymentStatus === "paid" || order.paymentLifecycleStatus === "APPROVED"
          ? order.total
          : 0,
    ),
  );
  const priorCompletedRefundsCop = (db.returns ?? [])
    .filter(
      (r) =>
        r.orderId === order.id &&
        r.id !== excludeReturnId &&
        r.status === "completed" &&
        (r.refundAmountCop ?? 0) > 0,
    )
    .reduce((sum, r) => sum + Math.round(r.refundAmountCop || 0), 0);

  return Math.max(0, actuallyPaidOnlineCop - priorCompletedRefundsCop);
}

export async function createReturnRequest(input: {
  orderId: string;
  orderItemId: string;
  quantityRequested: number;
  reason: string;
  customerComments?: string;
  resolutionType: "REFUND" | "PARTIAL_REFUND" | "EXCHANGE";
  requestedRefundAmountCop?: number;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const order = db.orders.find((o) => o.id === input.orderId);
    if (!order) throw new Error("Pedido no encontrado.");

    const item = order.items.find((i) => i.id === input.orderItemId) ?? order.items[0];
    if (!item) throw new Error("Artículo del pedido no encontrado.");

    if (input.quantityRequested <= 0 || input.quantityRequested > item.quantity - item.returnedQuantity) {
      throw new Error("Cantidad solicitada para devolución inválida.");
    }

    const maxGatewayRefundableCop = getMaxGatewayRefundableAmountCop(db, order);
    const defaultLineValueCop = item.unitPriceSnapshot * input.quantityRequested;
    const initialRefundCop =
      input.resolutionType === "EXCHANGE"
        ? 0
        : input.requestedRefundAmountCop !== undefined
          ? Math.round(input.requestedRefundAmountCop)
          : Math.min(defaultLineValueCop, maxGatewayRefundableCop);

    if (initialRefundCop < 0 || initialRefundCop > maxGatewayRefundableCop) {
      throw new Error(
        `Límite de reembolso por pasarela excedido (CRIT-03): El máximo reembolsable por pasarela para ${order.orderNumber} es $${maxGatewayRefundableCop.toLocaleString("es-CO")} COP (anticipo/pago efectivamente recibido menos devoluciones previas), pero se solicitó $${initialRefundCop.toLocaleString("es-CO")} COP.`,
      );
    }

    const targetWh = order.allocations[0]?.warehouseId ?? "wh-bog-01";
    const rmaRef = nextSequenceRef(db, "RMA");
    const rma: ReturnRequest = {
      id: `rma-${crypto.randomUUID().slice(0, 8)}`,
      rmaReference: rmaRef,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      status: "requested",
      reason: input.reason.trim(),
      customerComments: input.customerComments?.trim() ?? null,
      rejectionReason: null,
      inspectionNotes: null,
      resolutionType: input.resolutionType,
      returnCarrier: null,
      returnTrackingNumber: null,
      refundAmountCop: initialRefundCop,
      items: [
        {
          id: `rmai-${crypto.randomUUID().slice(0, 6)}`,
          orderItemId: item.id,
          variantId: item.variantId,
          sku: item.sku,
          productTitle: item.productTitle,
          quantityRequested: input.quantityRequested,
          quantityApproved: input.quantityRequested,
          unitPrice: item.unitPriceSnapshot,
          condition: "PENDING_INSPECTION",
          restockDecision: "PENDING",
          targetWarehouseId: targetWh,
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.returns.unshift(rma);
    order.returnIds.push(rma.id);

    outbox.audit({
      actorEmail: order.customerEmail,
      actorRole: "SUPPORT",
      action: "RETURN_REQUESTED",
      entityType: "ReturnRequest",
      entityId: rma.id,
      summary: `Solicitud de devolución ${rmaRef} creada para el pedido ${order.orderNumber} (Reembolso pasarela solicitado: $${initialRefundCop.toLocaleString("es-CO")} COP / Máx reembolsable: $${maxGatewayRefundableCop.toLocaleString("es-CO")} COP).`,
    });

    return rma;
  });
}

export async function processReturnInspection(input: {
  returnId: string;
  decision: "APPROVE_AND_COMPLETE" | "REJECT";
  condition: "SEALED_NEW" | "OPEN_BOX" | "DAMAGED" | "USED_CARTRIDGE";
  restockDecision: "RESTOCK_AVAILABLE" | "QUARANTINE_DAMAGED" | "DO_NOT_RESTOCK";
  warehouseId?: string;
  refundAmountCop?: number;
  inspectionNotes?: string;
  actorEmail?: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const rma = db.returns.find((r) => r.id === input.returnId);
    if (!rma) throw new Error("Devolución RMA no encontrada.");
    if (rma.status === "completed" || rma.status === "rejected") {
      throw new Error(`El RMA ${rma.rmaReference} ya fue finalizado.`);
    }

    const rmaItem = rma.items[0];
    if (!rmaItem) throw new Error("El RMA no tiene artículos.");

    if (input.decision === "REJECT") {
      rma.status = "rejected";
      rma.rejectionReason = input.inspectionNotes ?? "No cumple política sanitaria de sellos intactos.";
      rma.updatedAt = new Date().toISOString();
      return rma;
    }

    // Hygiene & Quality Rule: Damaged or Used filtration cartridges can NEVER be restocked as AVAILABLE!
    if (
      (input.condition === "DAMAGED" || input.condition === "USED_CARTRIDGE") &&
      input.restockDecision === "RESTOCK_AVAILABLE"
    ) {
      throw new Error(
        "Política de Calidad e Higiene Quavite: Un producto dañado o cartucho usado NUNCA puede reintegrarse al stock disponible para la venta.",
      );
    }

    const targetWh = input.warehouseId ?? rmaItem.targetWarehouseId ?? "wh-bog-01";
    const components = expandVariantToPhysicalComponents(
      db,
      rmaItem.variantId,
      rmaItem.quantityApproved,
    );

    for (const comp of components) {
      const level = db.inventoryLevels.find(
        (l) => l.variantId === comp.variantId && l.warehouseId === targetWh,
      );
      if (!level) continue;

      const prevOnHand = level.onHand;
      const prevAvail = level.available;

      if (input.restockDecision === "RESTOCK_AVAILABLE" && input.condition === "SEALED_NEW") {
        level.available += comp.quantityRequired;
        recomputeAndValidateInventoryLevel(level);

        appendInventoryMovement(db, {
          productId: level.productId,
          variantId: level.variantId,
          sku: level.sku,
          warehouseId: targetWh,
          previousOnHand: prevOnHand,
          newOnHand: level.onHand,
          previousAvailable: prevAvail,
          newAvailable: level.available,
          quantityDelta: comp.quantityRequired,
          category: "RETURN_RESTOCK",
          reason: `Reintegro a stock disponible tras inspección sanitaria aprobada (${rma.rmaReference})`,
          relatedDocumentId: rma.id,
          relatedDocumentRef: rma.rmaReference,
          userResponsible: input.actorEmail ?? "calidad@quavite.co",
        });
      } else if (input.restockDecision === "QUARANTINE_DAMAGED") {
        level.damaged += comp.quantityRequired;
        recomputeAndValidateInventoryLevel(level);

        appendInventoryMovement(db, {
          productId: level.productId,
          variantId: level.variantId,
          sku: level.sku,
          warehouseId: targetWh,
          previousOnHand: prevOnHand,
          newOnHand: level.onHand,
          previousAvailable: prevAvail,
          newAvailable: level.available,
          quantityDelta: comp.quantityRequired,
          category: "RETURN_DAMAGED",
          reason: `Ingreso a cuarentena/dañados por devolución ${rma.rmaReference} (${input.condition})`,
          relatedDocumentId: rma.id,
          relatedDocumentRef: rma.rmaReference,
          userResponsible: input.actorEmail ?? "calidad@quavite.co",
        });
      }
    }

    const order = db.orders.find((o) => o.id === rma.orderId);
    const effectiveRefundCop =
      input.refundAmountCop !== undefined
        ? Math.round(input.refundAmountCop)
        : Math.round(rma.refundAmountCop || 0);

    if (effectiveRefundCop < 0) {
      throw new Error("El monto de reembolso no puede ser negativo.");
    }

    if (order && effectiveRefundCop > 0) {
      const maxGatewayRefundableCop = getMaxGatewayRefundableAmountCop(db, order, rma.id);
      if (effectiveRefundCop > maxGatewayRefundableCop) {
        throw new Error(
          `Límite de reembolso por pasarela excedido (CRIT-03): El máximo reembolsable por pasarela para ${order.orderNumber} es $${maxGatewayRefundableCop.toLocaleString("es-CO")} COP (anticipo/pago efectivamente recibido: $${(order.paidAmountCop ?? 0).toLocaleString("es-CO")} COP menos devoluciones previas), pero se intentó aprobar un reembolso de $${effectiveRefundCop.toLocaleString("es-CO")} COP.`,
        );
      }
    }

    rmaItem.condition = input.condition;
    rmaItem.restockDecision = input.restockDecision;
    rma.inspectionNotes = input.inspectionNotes ?? "Inspección técnica completada.";
    rma.refundAmountCop = effectiveRefundCop;
    rma.status = "completed";
    rma.updatedAt = new Date().toISOString();

    if (order) {
      const ordItem = order.items.find((i) => i.id === rmaItem.orderItemId);
      if (ordItem) {
        ordItem.returnedQuantity += rmaItem.quantityApproved;
        ordItem.refundedAmountCop = (ordItem.refundedAmountCop ?? 0) + rma.refundAmountCop;
      }
      if (rma.refundAmountCop > 0) {
        const totalRefundedOnOrder = (order.refundedAmountCop ?? 0) + rma.refundAmountCop;
        order.refundedAmountCop = totalRefundedOnOrder;
        const isCodPendingMerchandiseCollection =
          order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
          (order.remainingBalanceOnDeliveryCop ?? 0) > 0 &&
          (order.paidAmountCop ?? 0) < order.total;

        if (isCodPendingMerchandiseCollection) {
          // CRIT-03: While merchandise ($300,000 COP) is still pending COD collection on delivery,
          // a partial or full refund of the $15,000 prepaid freight advance reduces only the
          // remaining gateway refundable balance and preserves the $300,000 collectible balance on the guide.
          order.paymentStatus = "partially_paid";
          order.paymentLifecycleStatus = "PARTIALLY_PAID";
        } else {
          const paidBaseline = order.paidAmountCop ?? order.total;
          order.paymentStatus =
            totalRefundedOnOrder >= paidBaseline ? "refunded" : "partially_refunded";
          order.paymentLifecycleStatus =
            totalRefundedOnOrder >= paidBaseline ? "REFUNDED" : "PARTIALLY_REFUNDED";
          order.fulfillmentLifecycleStatus = "RETURNED";
        }
      }
      order.timeline.push({
        id: `ev-${crypto.randomUUID().slice(0, 6)}`,
        type: "RETURN_COMPLETED",
        title: `Devolución ${rma.rmaReference} completada`,
        description: `Condición: ${input.condition} · Decisión stock: ${input.restockDecision} · Reembolso: $${rma.refundAmountCop.toLocaleString("es-CO")} COP.`,
        actor: input.actorEmail ?? "calidad@quavite.co",
        createdAt: new Date().toISOString(),
      });
    }

    outbox.emit("inventory.updated", { rmaReference: rma.rmaReference });
    return rma;
  });
}

/**
 * 10. ENTERPRISE & BUSINESS-LINE ANALYTICS ENGINE (100% REAL CALCULATED DATA)
 * Supports the 3 required dashboard views:
 *   - "ALL" (General)
 *   - "WATER_FILTERS" (Filtros de agua)
 *   - "ECOLOGICAL_PRODUCTS" (Productos ecológicos)
 * plus optional filters by date range, product, category, payment status, and fulfillment status.
 */
export interface BusinessLineAnalyticsFilters {
  businessLine?: "ALL" | BusinessLine;
  dateFrom?: string;
  dateTo?: string;
  productId?: string;
  category?: string;
  paymentStatus?: string;
  fulfillmentStatus?: string;
}

export function computeBusinessLineAnalytics(
  db: CommerceDatabaseState,
  filters: BusinessLineAnalyticsFilters = {},
) {
  const lineFilter = filters.businessLine ?? "ALL";

  const resolveItemBusinessLine = (item: OrderItem): BusinessLine => {
    if (item.businessLineSnapshot) return item.businessLineSnapshot;
    const prod = db.products.find((p) => p.id === item.productId);
    return prod?.businessLine ?? "WATER_FILTERS";
  };

  const resolveItemCategory = (item: OrderItem): string => {
    if (item.categorySnapshot) return item.categorySnapshot;
    const prod = db.products.find((p) => p.id === item.productId);
    return prod?.category ?? "General";
  };

  // Filter orders by date, paymentStatus, fulfillmentStatus
  const candidateOrders = db.orders.filter((o) => {
    if (filters.dateFrom && o.createdAt < filters.dateFrom) return false;
    if (filters.dateTo && o.createdAt.slice(0, 10) > filters.dateTo.slice(0, 10)) return false;
    if (
      filters.paymentStatus &&
      filters.paymentStatus !== "ALL" &&
      o.paymentStatus !== filters.paymentStatus &&
      o.paymentLifecycleStatus !== filters.paymentStatus
    ) {
      return false;
    }
    if (
      filters.fulfillmentStatus &&
      filters.fulfillmentStatus !== "ALL" &&
      o.fulfillmentStatus !== filters.fulfillmentStatus &&
      o.fulfillmentLifecycleStatus !== filters.fulfillmentStatus
    ) {
      return false;
    }
    return true;
  });

  // Identify mixed orders (containing both WATER_FILTERS and ECOLOGICAL_PRODUCTS)
  let mixedOrdersCount = 0;
  for (const ord of candidateOrders) {
    if (ord.status === "cancelled") continue;
    const linesSet = new Set(ord.items.map((i) => resolveItemBusinessLine(i)));
    if (linesSet.has("WATER_FILTERS") && linesSet.has("ECOLOGICAL_PRODUCTS")) {
      mixedOrdersCount += 1;
    }
  }

  // Build map of approved product refunds by orderItemId from completed RMAs
  const approvedRefundsByOrderItem = new Map<string, number>();
  for (const rma of db.returns) {
    if (rma.status !== "completed" || rma.refundAmountCop <= 0) continue;
    const totalRmaItemsValue = rma.items.reduce(
      (s, ri) => s + ri.unitPrice * ri.quantityApproved,
      0,
    );
    let remRefund = rma.refundAmountCop;
    for (let i = 0; i < rma.items.length; i++) {
      const ri = rma.items[i];
      const isLast = i === rma.items.length - 1;
      const share =
        isLast || totalRmaItemsValue <= 0
          ? remRefund
          : Math.min(
              remRefund,
              Math.round(
                rma.refundAmountCop * ((ri.unitPrice * ri.quantityApproved) / totalRmaItemsValue),
              ),
            );
      remRefund -= share;
      approvedRefundsByOrderItem.set(
        ri.orderItemId,
        (approvedRefundsByOrderItem.get(ri.orderItemId) ?? 0) + share,
      );
    }
  }

  let paidProductSalesCop = 0;
  let allocatedDiscountsCop = 0;
  let approvedRefundsCop = 0;
  let cogsCop = 0;
  let allocatedShippingRevenueCop = 0;
  let merchantFundedShippingCostCop = 0;
  let allocatedPaymentFeesCop = 0;
  let unitsSold = 0;
  let individualUnitsSold = 0;
  let packsSold = 0;
  let physicalBaseUnitsDeducted = 0;
  let distinctOrdersInView = 0;
  let distinctPaidOrdersInView = 0;
  let codOrdersCount = 0;
  let codPendingCollectionCop = 0;
  let codConfirmedCollectionsCop = 0;
  let codPendingCarrierSettlementCop = 0;
  let codSettledToMerchantCop = 0;
  const incompleteCostSkusSet = new Set<string>();

  const categoryStatsMap = new Map<
    string,
    {
      category: string;
      businessLine: BusinessLine;
      unitsSold: number;
      packsSold: number;
      grossSalesCop: number;
      netSalesCop: number;
      costCop: number;
      grossProfitCop: number;
    }
  >();

  const skuStatsMap = new Map<
    string,
    {
      sku: string;
      productId: string;
      businessLine: BusinessLine;
      category: string;
      title: string;
      unitsSold: number;
      grossSalesCop: number;
      netSalesCop: number;
      costCop: number;
      costIncomplete: boolean;
    }
  >();

  const dailyTrendsMap = new Map<
    string,
    {
      date: string;
      netSalesCop: number;
      grossProfitCop: number;
      ordersCount: number;
      unitsSold: number;
    }
  >();

  for (const ord of candidateOrders) {
    // Filter items in this order that match businessLine, productId, and category
    const matchingItems = ord.items.filter((item) => {
      const itemLine = resolveItemBusinessLine(item);
      const itemCat = resolveItemCategory(item);
      if (lineFilter !== "ALL" && itemLine !== lineFilter) return false;
      if (filters.productId && filters.productId !== "ALL" && item.productId !== filters.productId)
        return false;
      if (filters.category && filters.category !== "ALL" && itemCat !== filters.category)
        return false;
      return true;
    });

    if (matchingItems.length === 0) continue;
    distinctOrdersInView += 1;

    // Attribute COD balances, confirmed collections, and carrier settlements proportionally to matching items
    if (
      ord.status !== "cancelled" &&
      (ord.paymentProvider === "CASH_ON_DELIVERY" || Boolean(ord.codControl))
    ) {
      codOrdersCount += 1;
      const ordSub = ord.items.reduce((s, i) => s + i.lineTotal, 0);
      const matchSub = matchingItems.reduce((s, i) => s + i.lineTotal, 0);
      const shareRatio = ordSub > 0 ? matchSub / ordSub : 1;

      const remOnDelivery = Math.round(
        (ord.remainingBalanceOnDeliveryCop ?? 0) * shareRatio,
      );
      const totalAttributed = Math.round(ord.total * shareRatio);
      const codStatus = ord.codControl?.codDeliveryStatus;
      const settlementStatus = ord.codControl?.carrierSettlementStatus;

      if (
        codStatus !== "REFUSED" &&
        codStatus !== "RETURNING_TO_SENDER" &&
        codStatus !== "RETURNED" &&
        remOnDelivery > 0
      ) {
        codPendingCollectionCop += remOnDelivery;
      }
      if (codStatus === "COD_COLLECTION_CONFIRMED" || ord.paymentStatus === "paid") {
        codConfirmedCollectionsCop += totalAttributed;
      }
      if (settlementStatus === "COLLECTED_BY_CARRIER_SETTLEMENT_PENDING") {
        codPendingCarrierSettlementCop += totalAttributed;
      } else if (settlementStatus === "SETTLEMENT_RECEIVED_BY_MERCHANT") {
        codSettledToMerchantCop += totalAttributed;
      }
    }

    const isPaid =
      ord.status !== "cancelled" &&
      (ord.paymentStatus === "paid" ||
        ord.paymentStatus === "partially_refunded" ||
        ord.paymentStatus === "refunded" ||
        ord.paymentLifecycleStatus === "APPROVED" ||
        ord.paymentLifecycleStatus === "PARTIALLY_REFUNDED" ||
        ord.paymentLifecycleStatus === "REFUNDED");

    if (!isPaid) continue;
    distinctPaidOrdersInView += 1;

    // Ensure order-level discounts, shipping, and gateway fees are deterministically allocated across all items
    const orderSubtotal = ord.items.reduce((s, i) => s + i.lineTotal, 0);
    const estOrderFee =
      ord.paymentProvider === "WOMPI" || ord.paymentProvider === "MERCADO_PAGO"
        ? Math.round(ord.total * 0.029 + 800)
        : 0;
    // Actual carrier cost borne by merchant when shipping was free to customer
    const orderShipmentsCost = db.shipments
      .filter((s) => s.orderId === ord.id)
      .reduce((s, x) => s + x.shippingCost, 0);
    const orderMerchantShippingCost =
      ord.shippingCost === 0
        ? orderShipmentsCost > 0
          ? orderShipmentsCost
          : 12900
        : Math.max(0, orderShipmentsCost - ord.shippingCost);

    let remDisc = ord.discountTotal;
    let remShip = ord.shippingCost;
    let remMerchantShip = orderMerchantShippingCost;
    let remFee = estOrderFee;

    const itemAllocations = new Map<
      string,
      { disc: number; ship: number; merchantShip: number; fee: number }
    >();

    for (let i = 0; i < ord.items.length; i++) {
      const it = ord.items[i];
      const isLast = i === ord.items.length - 1;
      const w = orderSubtotal > 0 ? it.lineTotal / orderSubtotal : 0;

      const d = isLast ? remDisc : Math.min(remDisc, Math.round(ord.discountTotal * w));
      remDisc -= d;
      const sh = isLast ? remShip : Math.min(remShip, Math.round(ord.shippingCost * w));
      remShip -= sh;
      const msh = isLast
        ? remMerchantShip
        : Math.min(remMerchantShip, Math.round(orderMerchantShippingCost * w));
      remMerchantShip -= msh;
      const f = isLast ? remFee : Math.min(remFee, Math.round(estOrderFee * w));
      remFee -= f;

      itemAllocations.set(it.id, { disc: d, ship: sh, merchantShip: msh, fee: f });
    }

    const dayKey = ord.createdAt.slice(0, 10);
    const dayEntry = dailyTrendsMap.get(dayKey) ?? {
      date: dayKey,
      netSalesCop: 0,
      grossProfitCop: 0,
      ordersCount: 0,
      unitsSold: 0,
    };
    dayEntry.ordersCount += 1;

    for (const item of matchingItems) {
      const alloc = itemAllocations.get(item.id) ?? {
        disc: item.discountSnapshot ?? 0,
        ship: item.allocatedShippingCop ?? 0,
        merchantShip: 0,
        fee: item.allocatedPaymentFeeCop ?? 0,
      };
      const itemRefund =
        approvedRefundsByOrderItem.get(item.id) ?? item.refundedAmountCop ?? 0;

      const itemGross = item.lineTotal;
      const itemNet = Math.max(0, itemGross - alloc.disc - itemRefund);
      const isCostMissing =
        Boolean(item.costIncompleteSnapshot) ||
        item.unitCostSnapshot === null ||
        item.unitCostSnapshot === undefined ||
        item.unitCostSnapshot <= 0;

      // Attribute COGS only for non-restocked sold units (if an item was returned and restocked as available, its COGS is reversed)
      const netSoldQty = Math.max(0, item.quantity - item.returnedQuantity);
      const itemCogs = isCostMissing ? 0 : item.unitCostSnapshot * netSoldQty;

      if (isCostMissing) {
        incompleteCostSkusSet.add(item.sku);
      }

      paidProductSalesCop += itemGross;
      allocatedDiscountsCop += alloc.disc;
      approvedRefundsCop += itemRefund;
      cogsCop += itemCogs;
      allocatedShippingRevenueCop += alloc.ship;
      merchantFundedShippingCostCop += alloc.merchantShip;
      allocatedPaymentFeesCop += alloc.fee;
      unitsSold += item.quantity;

      const packMultiplier = Math.max(1, item.unitsPerPackSnapshot ?? 1);
      const isPackOrBundle = packMultiplier > 1 || Boolean(item.isBundle);
      if (isPackOrBundle) {
        packsSold += item.quantity;
      } else {
        individualUnitsSold += item.quantity;
      }
      physicalBaseUnitsDeducted += item.quantity * packMultiplier;

      dayEntry.netSalesCop += itemNet;
      dayEntry.grossProfitCop += itemNet - itemCogs;
      dayEntry.unitsSold += item.quantity;

      const itemLine = resolveItemBusinessLine(item);
      const itemCat = resolveItemCategory(item);
      const catEntry = categoryStatsMap.get(itemCat) ?? {
        category: itemCat,
        businessLine: itemLine,
        unitsSold: 0,
        packsSold: 0,
        grossSalesCop: 0,
        netSalesCop: 0,
        costCop: 0,
        grossProfitCop: 0,
      };
      catEntry.unitsSold += item.quantity;
      if (isPackOrBundle) catEntry.packsSold += item.quantity;
      catEntry.grossSalesCop += itemGross;
      catEntry.netSalesCop += itemNet;
      catEntry.costCop += itemCogs;
      catEntry.grossProfitCop += itemNet - itemCogs;
      categoryStatsMap.set(itemCat, catEntry);

      const skuEntry = skuStatsMap.get(item.sku) ?? {
        sku: item.sku,
        productId: item.productId,
        businessLine: itemLine,
        category: itemCat,
        title: `${item.productTitle} — ${item.variantTitle}`,
        unitsSold: 0,
        grossSalesCop: 0,
        netSalesCop: 0,
        costCop: 0,
        costIncomplete: false,
      };
      skuEntry.unitsSold += item.quantity;
      skuEntry.grossSalesCop += itemGross;
      skuEntry.netSalesCop += itemNet;
      skuEntry.costCop += itemCogs;
      if (isCostMissing) skuEntry.costIncomplete = true;
      skuStatsMap.set(item.sku, skuEntry);
    }

    dailyTrendsMap.set(dayKey, dayEntry);
  }

  // Net product sales, excluding taxes and shipping: Paid product sales minus allocated discounts and approved product refunds
  const netProductSalesCop = Math.max(
    0,
    paidProductSalesCop - allocatedDiscountsCop - approvedRefundsCop,
  );
  const grossProfitCop = netProductSalesCop - cogsCop;
  const grossMarginPercent =
    netProductSalesCop > 0
      ? Number(((grossProfitCop / netProductSalesCop) * 100).toFixed(2))
      : 0;
  const estimatedContributionCop =
    grossProfitCop - allocatedPaymentFeesCop - merchantFundedShippingCostCop;

  // Inventory filtered by business line, productId, category
  const matchingProducts = db.products.filter((p) => {
    const pLine = p.businessLine ?? "WATER_FILTERS";
    if (lineFilter !== "ALL" && pLine !== lineFilter) return false;
    if (filters.productId && filters.productId !== "ALL" && p.id !== filters.productId)
      return false;
    if (filters.category && filters.category !== "ALL" && p.category !== filters.category)
      return false;
    return true;
  });
  const matchingProductIds = new Set(matchingProducts.map((p) => p.id));

  const filteredLevels = db.inventoryLevels.filter((l) => matchingProductIds.has(l.productId));
  for (const lvl of filteredLevels) {
    if (!(lvl.unitCost > 0)) {
      incompleteCostSkusSet.add(lvl.sku);
    }
  }

  const inventoryValueAtCostCop = filteredLevels.reduce(
    (sum, l) => sum + l.onHand * Math.max(0, l.unitCost),
    0,
  );
  const currentOnHandUnits = filteredLevels.reduce((sum, l) => sum + l.onHand, 0);
  const availableUnits = filteredLevels.reduce((sum, l) => sum + l.available, 0);
  const committedUnits = filteredLevels.reduce((sum, l) => sum + l.committed, 0);
  const reservedUnits = filteredLevels.reduce((sum, l) => sum + l.reserved, 0);
  const unavailableUnits = filteredLevels.reduce((sum, l) => sum + l.unavailable, 0);
  const incomingUnits = filteredLevels.reduce((sum, l) => sum + l.incoming, 0);

  const lowStockLevels = filteredLevels.filter(
    (l) => l.available > 0 && l.available <= l.reorderPoint,
  );
  const outOfStockLevels = filteredLevels.filter((l) => l.available === 0);

  const bestSellingProducts = [...skuStatsMap.values()]
    .sort((a, b) => b.netSalesCop - a.netSalesCop)
    .map((item, idx) => ({
      ...item,
      revenueCop: item.grossSalesCop,
      profitCop: item.netSalesCop - item.costCop,
      marginPercent:
        item.netSalesCop > 0
          ? Number((((item.netSalesCop - item.costCop) / item.netSalesCop) * 100).toFixed(2))
          : 0,
      abcClass: idx === 0 ? ("A" as const) : idx === 1 ? ("B" as const) : ("C" as const),
    }));

  const salesTrendsByDate = [...dailyTrendsMap.values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  const salesByCategory = [...categoryStatsMap.values()].sort(
    (a, b) => b.netSalesCop - a.netSalesCop,
  );

  return {
    businessLine: lineFilter,
    paidProductSalesCop,
    allocatedDiscountsCop,
    approvedRefundsCop,
    netProductSalesCop,
    cogsCop,
    hasIncompleteCosts: incompleteCostSkusSet.size > 0,
    incompleteCostSkus: [...incompleteCostSkusSet],
    grossProfitCop,
    grossMarginPercent,
    allocatedShippingRevenueCop,
    merchantFundedShippingCostCop,
    allocatedPaymentFeesCop,
    estimatedContributionCop,
    ordersCount: distinctOrdersInView,
    paidOrdersCount: distinctPaidOrdersInView,
    mixedOrdersCount,
    unitsSold,
    individualUnitsSold,
    packsSold,
    physicalBaseUnitsDeducted,
    codMetrics: {
      codOrdersCount,
      codPendingCollectionCop,
      codConfirmedCollectionsCop,
      codPendingCarrierSettlementCop,
      codSettledToMerchantCop,
    },
    inventoryValueAtCostCop,
    currentOnHandUnits,
    availableUnits,
    committedUnits,
    reservedUnits,
    unavailableUnits,
    incomingUnits,
    lowStockCount: lowStockLevels.length,
    outOfStockCount: outOfStockLevels.length,
    lowStockLevels,
    outOfStockLevels,
    bestSellingProducts,
    salesByCategory,
    salesTrendsByDate,
  };
}

export function computeEnterpriseAnalytics(db: CommerceDatabaseState) {
  const general = computeBusinessLineAnalytics(db, { businessLine: "ALL" });
  const waterFilters = computeBusinessLineAnalytics(db, { businessLine: "WATER_FILTERS" });
  const ecologicalProducts = computeBusinessLineAnalytics(db, {
    businessLine: "ECOLOGICAL_PRODUCTS",
  });

  // Stock by warehouse
  const stockByWarehouse = db.warehouses.map((wh) => {
    const levels = db.inventoryLevels.filter((l) => l.warehouseId === wh.id);
    return {
      warehouseId: wh.id,
      code: wh.code,
      name: wh.name,
      city: wh.city,
      onHand: levels.reduce((s, l) => s + l.onHand, 0),
      available: levels.reduce((s, l) => s + l.available, 0),
      committed: levels.reduce((s, l) => s + l.committed, 0),
      unavailable: levels.reduce((s, l) => s + l.unavailable, 0),
      incoming: levels.reduce((s, l) => s + l.incoming, 0),
      valuationCop: levels.reduce((s, l) => s + l.onHand * l.unitCost, 0),
    };
  });

  // Carrier performance
  const carrierStats = Object.values(COLOMBIAN_CARRIERS).map((c) => {
    const list = db.shipments.filter((s) => s.carrierCode === c.code);
    return {
      carrierCode: c.code,
      carrierName: c.name,
      totalShipments: list.length,
      inTransit: list.filter((s) => s.status === "IN_TRANSIT" || s.status === "OUT_FOR_DELIVERY")
        .length,
      delivered: list.filter((s) => s.status === "DELIVERED").length,
      exceptions: list.filter(
        (s) =>
          s.status === "DELAYED" ||
          s.status === "DELIVERY_EXCEPTION" ||
          s.status === "INCORRECT_ADDRESS",
      ).length,
      averageCostCop:
        list.length > 0
          ? Math.round(list.reduce((s, x) => s + x.shippingCost, 0) / list.length)
          : 0,
    };
  });

  const repeatCustomersCount = db.customers.filter((c) => c.totalOrders > 1).length;
  const abandonedCartAnalytics = computeAbandonedCartAnalytics(db);

  const paymentsList = db.payments ?? [];
  const webhookEventsList = db.webhookEvents ?? [];
  const paymentStats = {
    totalTransactions: paymentsList.length,
    approvedCount: paymentsList.filter((p) => p.status === "APPROVED").length,
    pendingCount: paymentsList.filter((p) => p.status === "PENDING" || p.status === "CREATED")
      .length,
    declinedCount: paymentsList.filter((p) => p.status === "DECLINED").length,
    expiredCount: paymentsList.filter((p) => p.status === "EXPIRED").length,
    refundedCount: paymentsList.filter(
      (p) => p.status === "REFUNDED" || p.status === "PARTIALLY_REFUNDED",
    ).length,
    failedWebhooksCount: webhookEventsList.filter((w) => !w.signatureValid || !w.processed).length,
  };

  return {
    grossSalesCop: general.paidProductSalesCop,
    netSalesCop: general.netProductSalesCop,
    totalDiscountsCop: general.allocatedDiscountsCop,
    totalRefundsCop: general.approvedRefundsCop,
    shippingRevenueCop: general.allocatedShippingRevenueCop,
    merchantFundedShippingCostCop: general.merchantFundedShippingCostCop,
    allocatedPaymentFeesCop: general.allocatedPaymentFeesCop,
    estimatedContributionCop: general.estimatedContributionCop,
    totalCogsCop: general.cogsCop,
    hasIncompleteCosts: general.hasIncompleteCosts,
    incompleteCostSkus: general.incompleteCostSkus,
    grossProfitCop: general.grossProfitCop,
    grossMarginPercent: Number(general.grossMarginPercent.toFixed(1)),
    totalOrders: db.orders.length,
    paidOrdersCount: general.paidOrdersCount,
    mixedOrdersCount: general.mixedOrdersCount,
    pendingOrdersCount: db.orders.filter(
      (o) => o.status === "pending_payment" || o.status === "paid" || o.status === "processing",
    ).length,
    cancelledOrdersCount: db.orders.filter((o) => o.status === "cancelled").length,
    failedPaymentsCount: paymentStats.declinedCount + paymentStats.expiredCount,
    averageOrderValueCop:
      general.paidOrdersCount > 0
        ? Math.round(general.netProductSalesCop / general.paidOrdersCount)
        : 0,
    totalUnitsSold: general.unitsSold,
    inventoryValuationCostCop: general.inventoryValueAtCostCop,
    totalOnHandUnits: general.currentOnHandUnits,
    totalAvailableUnits: general.availableUnits,
    totalCommittedUnits: general.committedUnits,
    totalUnavailableUnits: general.unavailableUnits,
    totalIncomingUnits: general.incomingUnits,
    lowStockCount: general.lowStockCount,
    outOfStockCount: general.outOfStockCount,
    totalCustomers: db.customers.length,
    repeatCustomersCount,
    salesBySku: general.bestSellingProducts,
    salesTrendsByDate: general.salesTrendsByDate,
    stockByWarehouse,
    carrierStats,
    paymentStats,
    abandonedCartAnalytics,
    byBusinessLine: {
      ALL: general,
      WATER_FILTERS: waterFilters,
      ECOLOGICAL_PRODUCTS: ecologicalProducts,
    },
  };
}

/**
 * 10b. COMPLETE 360° ORDER TRACEABILITY TIMELINE
 * Links order creation, payment attempts/confirmations, stock reservations/movements,
 * preparation/dispatch, carrier & tracking number, delivery, cancellations, returns, and refunds.
 */
export interface OrderTraceabilityEntry {
  id: string;
  timestamp: string;
  stage:
    | "ORDER_CREATED"
    | "PAYMENT"
    | "STOCK_RESERVATION"
    | "INVENTORY_MOVEMENT"
    | "FULFILLMENT"
    | "SHIPMENT"
    | "DELIVERY"
    | "RETURN_REFUND"
    | "CANCELLATION";
  title: string;
  description: string;
  actor: string;
  reference: string | null;
  businessLine?: BusinessLine | null;
}

export function getOrderCompleteTraceability(
  db: CommerceDatabaseState,
  orderIdOrNumber: string,
  session?: AdminSession | null,
) {
  const clean = orderIdOrNumber.trim();
  const rawOrder = db.orders.find(
    (o) => o.id === clean || o.orderNumber.toUpperCase() === clean.toUpperCase(),
  );
  if (!rawOrder) return null;

  let canViewSkuCost = true;
  let canViewCustomerPii = true;
  let canViewPayments = true;
  let allowedWhIds: string[] = [];

  if (session) {
    const effectiveAccess = resolveEffectiveRolePermissions(session, db.customRoles);
    const hasCustomRole = Boolean(
      session.customRoleId &&
        (db.customRoles ?? []).some((r) => r.id === session.customRoleId && !r.archived),
    );
    const canReadOrders =
      effectiveAccess.isExecutive ||
      (hasCustomRole
        ? Boolean(effectiveAccess.modulePermissions.orders?.includes("view"))
        : hasPermission(session.role, "orders:read"));
    if (!canReadOrders) {
      throw new Error(
        `Acceso denegado: El puesto '${effectiveAccess.roleName}' no tiene permiso para consultar expedientes de pedidos.`,
      );
    }

    allowedWhIds = effectiveAccess.allowedWarehouseIds;
    if (allowedWhIds.length > 0) {
      const orderTouchesAllowedWh =
        rawOrder.allocations.some((a) => allowedWhIds.includes(a.warehouseId)) ||
        db.shipments.some(
          (s) => s.orderId === rawOrder.id && allowedWhIds.includes(s.warehouseId),
        );
      if (!orderTouchesAllowedWh) {
        throw new Error(
          `Acceso denegado por alcance de bodega: El pedido ${rawOrder.orderNumber} pertenece a otra bodega y tu puesto está limitado a [${allowedWhIds.join(", ")}].`,
        );
      }
    }

    canViewSkuCost = effectiveAccess.canViewSkuCost;
    canViewCustomerPii = effectiveAccess.canViewCustomerPii;
    canViewPayments =
      effectiveAccess.isExecutive ||
      (hasCustomRole
        ? Boolean(
            effectiveAccess.modulePermissions.payments?.includes("view") ||
              effectiveAccess.modulePermissions.orders?.includes("approve"),
          )
        : hasPermission(session.role, "orders:write"));
  }

  const order: Order = {
    ...rawOrder,
    ...(canViewSkuCost ? {} : { internalCarrierCostCop: 0 }),
    ...(canViewCustomerPii
      ? {}
      : {
          customerEmail: "[REDACTADO-RBAC]",
          customerPhone: "[REDACTADO-RBAC]",
          customerDocument: "[REDACTADO-RBAC]",
          shippingAddress: {
            ...rawOrder.shippingAddress,
            addressLine1: `${rawOrder.shippingAddress.addressLine1.slice(0, 10)}•••`,
            phone: "[REDACTADO-RBAC]",
          },
        }),
    items: rawOrder.items.map((it) =>
      canViewSkuCost ? it : { ...it, unitCostSnapshot: 0 },
    ),
  };

  const entries: OrderTraceabilityEntry[] = [];

  // 1. Order timeline events (creation, fulfillment transitions, cancellations)
  for (const ev of order.timeline) {
    entries.push({
      id: `tl-${ev.id}`,
      timestamp: ev.createdAt,
      stage:
        ev.type.includes("CANCEL")
          ? "CANCELLATION"
          : ev.type.includes("RETURN")
            ? "RETURN_REFUND"
            : ev.type.includes("DELIVER")
              ? "DELIVERY"
              : ev.type.includes("SHIP") || ev.type.includes("FULFILL")
                ? "FULFILLMENT"
                : ev.type.includes("PAY")
                  ? "PAYMENT"
                  : "ORDER_CREATED",
      title: ev.title,
      description: ev.description,
      actor: ev.actor,
      reference: order.orderNumber,
    });
  }

  // 2. Payment transactions & state transitions
  const orderPayments = (db.payments ?? []).filter(
    (p) => p.orderId === order.id || p.reference === order.paymentTransactionRef,
  );
  for (const pay of orderPayments) {
    for (const h of pay.history) {
      entries.push({
        id: `pay-${pay.id}-${h.timestamp}-${h.toState}`,
        timestamp: h.timestamp,
        stage: "PAYMENT",
        title: `Pago ${pay.provider} (${pay.reference}): ${h.fromState ?? "INICIO"} → ${h.toState}`,
        description: `${h.reason}${h.externalTransactionId ? ` · ID Pasarela: ${h.externalTransactionId}` : ""}`,
        actor: h.actor,
        reference: h.externalTransactionId ?? pay.reference,
      });
    }
  }

  // 3. Stock reservations
  const orderReservations = db.reservations.filter((r) => r.orderId === order.id);
  for (const res of orderReservations) {
    entries.push({
      id: `res-${res.id}`,
      timestamp: res.createdAt,
      stage: "STOCK_RESERVATION",
      title: `Reserva de Inventario (${res.sku}) — Estado: ${res.status}`,
      description: `Cantidad: ${res.quantity} uds en bodega ${res.warehouseId} (Expira: ${res.expiresAt.slice(0, 16).replace("T", " ")})`,
      actor: "Motor de Inventario ACID",
      reference: res.id,
    });
  }

  // 4. Physical inventory movements linked to this order or its RMAs
  const orderRmaIds = new Set(order.returnIds);
  const orderMovements = db.inventoryMovements.filter(
    (m) =>
      m.relatedDocumentId === order.id ||
      m.relatedDocumentRef === order.orderNumber ||
      (m.relatedDocumentId && orderRmaIds.has(m.relatedDocumentId)),
  );
  for (const mov of orderMovements) {
    entries.push({
      id: `mov-${mov.id}`,
      timestamp: mov.timestamp,
      stage: "INVENTORY_MOVEMENT",
      title: `Movimiento ${mov.reference} (${mov.category}) · SKU ${mov.sku}`,
      description: `Delta: ${mov.quantityDelta > 0 ? `+${mov.quantityDelta}` : mov.quantityDelta} uds | Físico: ${mov.previousOnHand} → ${mov.newOnHand} | Disponible: ${mov.previousAvailable} → ${mov.newAvailable} | Motivo: ${mov.reason}`,
      actor: mov.userResponsible,
      reference: mov.reference,
      businessLine: mov.businessLine ?? null,
    });
  }

  // 5. Shipments & carrier tracking events
  const orderShipments = db.shipments.filter((s) => s.orderId === order.id);
  for (const shp of orderShipments) {
    entries.push({
      id: `shp-created-${shp.id}`,
      timestamp: shp.dispatchedAt ?? shp.createdAt,
      stage: "SHIPMENT",
      title: `Despacho ${shp.shipmentReference} · ${shp.carrierName} (Guía ${shp.trackingNumber ?? "Pendiente"})`,
      description: `Servicio: ${shp.carrierService} · Bodega: ${shp.warehouseName} → Destino: ${shp.destinationCity}, ${shp.destinationDepartment}`,
      actor: "Logística & Despachos",
      reference: shp.trackingNumber ?? shp.shipmentReference,
    });
    for (const tev of shp.events) {
      entries.push({
        id: `shp-ev-${tev.id}`,
        timestamp: tev.occurredAt,
        stage: tev.normalizedStatus === "DELIVERED" ? "DELIVERY" : "SHIPMENT",
        title: `${shp.carrierName} [${shp.trackingNumber ?? shp.shipmentReference}]: ${tev.title}`,
        description: `${tev.description}${tev.locationCity ? ` (${tev.locationCity})` : ""}`,
        actor: shp.carrierName,
        reference: shp.trackingNumber ?? shp.shipmentReference,
      });
    }
  }

  // 6. Returns (RMAs) and refunds
  const orderReturns = db.returns.filter((r) => r.orderId === order.id);
  for (const rma of orderReturns) {
    entries.push({
      id: `rma-${rma.id}`,
      timestamp: rma.updatedAt || rma.createdAt,
      stage: "RETURN_REFUND",
      title: `Devolución / RMA ${rma.rmaReference} — Estado: ${rma.status.toUpperCase()}`,
      description: `Motivo: ${rma.reason} · Resolución: ${rma.resolutionType} · Reembolso: $${rma.refundAmountCop.toLocaleString("es-CO")} COP${rma.items[0] ? ` · Decisión Stock: ${rma.items[0].restockDecision} (${rma.items[0].condition})` : ""}`,
      actor: "Calidad & Postventa",
      reference: rma.rmaReference,
    });
  }

  entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  return {
    order,
    payments: canViewPayments ? orderPayments : [],
    reservations:
      allowedWhIds.length > 0
        ? orderReservations.filter((r) => allowedWhIds.includes(r.warehouseId))
        : orderReservations,
    movements:
      allowedWhIds.length > 0
        ? orderMovements.filter((m) => allowedWhIds.includes(m.warehouseId))
        : orderMovements,
    shipments:
      allowedWhIds.length > 0
        ? orderShipments.filter((s) => allowedWhIds.includes(s.warehouseId))
        : orderShipments,
    returns: orderReturns,
    timeline: entries,
  };
}

/**
 * 11. FULL CRUD OPERATIONS WITH IMMUTABLE AUDIT LOGGING
 */

export async function updateInventoryLowStockThreshold(input: {
  variantId: string;
  warehouseId: string;
  reorderPoint: number;
  reorderQuantity?: number;
  actorEmail: string;
  actorRole: UserRole;
}) {
  if (input.reorderPoint < 0) {
    throw new Error("El umbral de alerta de stock bajo no puede ser negativo.");
  }
  return commerceDb.withTransaction((db, outbox) => {
    const level = db.inventoryLevels.find(
      (l) => l.variantId === input.variantId && l.warehouseId === input.warehouseId,
    );
    if (!level) throw new Error("Registro de inventario no encontrado.");
    const prevPoint = level.reorderPoint;
    level.reorderPoint = Math.round(input.reorderPoint);
    if (input.reorderQuantity !== undefined && input.reorderQuantity > 0) {
      level.reorderQuantity = Math.round(input.reorderQuantity);
    }
    level.updatedAt = new Date().toISOString();

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "LOW_STOCK_THRESHOLD_UPDATED",
      entityType: "InventoryLevel",
      entityId: level.id,
      summary: `Umbral de stock bajo para SKU ${level.sku} (${level.warehouseId}) actualizado: ${prevPoint} → ${level.reorderPoint} uds.`,
    });
    outbox.emit("inventory.updated", { sku: level.sku, warehouseId: level.warehouseId });
    return level;
  });
}

export async function updateCatalogProductAndVariant(input: {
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
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const product = db.products.find((p) => p.id === input.productId);
    if (!product) throw new Error("Producto no encontrado.");

    const changes: string[] = [];
    if (input.title && input.title.trim() !== product.title) {
      changes.push(`Título: "${product.title}" → "${input.title.trim()}"`);
      product.title = input.title.trim();
    }
    if (input.businessLine && input.businessLine !== product.businessLine) {
      changes.push(`Línea de negocio: ${product.businessLine} → ${input.businessLine}`);
      product.businessLine = input.businessLine;
    }
    if (input.category && input.category.trim() !== product.category) {
      changes.push(`Categoría: "${product.category}" → "${input.category.trim()}"`);
      product.category = input.category.trim();
    }
    if (input.description && input.description.trim() !== product.description) {
      product.description = input.description.trim();
      product.descriptionHtml = sanitizeStorefrontHtml(
        `<p>${escapeHtmlText(input.description.trim())}</p>`,
      );
      changes.push("Descripción actualizada");
    }
    if (input.technicalSpecs !== undefined && input.technicalSpecs.trim() !== product.technicalSpecs) {
      product.technicalSpecs = input.technicalSpecs.trim();
      changes.push("Especificaciones técnicas actualizadas");
    }
    if (input.installationGuide !== undefined && input.installationGuide.trim() !== product.installationGuide) {
      product.installationGuide = input.installationGuide.trim();
      changes.push("Guía de uso/instalación actualizada");
    }
    if (input.capacityInfo !== undefined && input.capacityInfo.trim() !== product.capacityInfo) {
      product.capacityInfo = input.capacityInfo.trim();
      changes.push("Capacidad/rendimiento actualizado");
    }
    if (input.manufacturerName !== undefined) {
      const nextMfg = input.manufacturerName?.trim() || null;
      if (nextMfg !== (product.manufacturerName ?? null)) {
        product.manufacturerName = nextMfg;
        changes.push(`Fabricante / Tecnología: "${nextMfg ?? "Por defecto"}"`);
      }
    }
    if (input.distributorName !== undefined) {
      const nextDist = input.distributorName?.trim() || null;
      if (nextDist !== (product.distributorName ?? null)) {
        product.distributorName = nextDist;
        changes.push(`Comercializador: "${nextDist ?? "Por defecto"}"`);
      }
    }
    if (input.manufacturerReference !== undefined) {
      const nextRef = input.manufacturerReference?.trim() || product.reference;
      if (nextRef !== product.manufacturerReference) {
        product.manufacturerReference = nextRef;
        changes.push(`Referencia técnica (Ref): "${nextRef}"`);
      }
    }
    if (input.status && input.status !== product.status) {
      changes.push(`Estado: ${product.status} → ${input.status}`);
      product.status = input.status;
    }
    if (input.images && input.images.length > 0) {
      product.images = input.images
        .filter((img) => Boolean(img.url?.trim()))
        .map((img) => ({
          url: validateSafeImageUrlOrDataUri(img.url) ?? "/images/products/quavite-chrome-1.webp",
          altText: escapeHtmlText(img.altText?.trim() || product.title),
          width: 800,
          height: 800,
        }));
      changes.push(`Imágenes actualizadas (${product.images.length})`);
    }
    if (input.cardConfig) {
      product.cardConfig = {
        backgroundColor:
          input.cardConfig.backgroundColor ??
          product.cardConfig?.backgroundColor ??
          "#F4F8FB",
        imageScale: input.cardConfig.imageScale ?? product.cardConfig?.imageScale ?? 1,
        imagePositionX:
          input.cardConfig.imagePositionX ?? product.cardConfig?.imagePositionX ?? 50,
        imagePositionY:
          input.cardConfig.imagePositionY ?? product.cardConfig?.imagePositionY ?? 50,
        objectFit: input.cardConfig.objectFit ?? product.cardConfig?.objectFit ?? "contain",
      };
      changes.push("Apariencia de tarjeta actualizada");
    }
    if (input.sustainability) {
      product.sustainability = {
        isCompostable: Boolean(input.sustainability.isCompostable),
        compostabilityType: input.sustainability.compostabilityType ?? null,
        certificationStandard:
          input.sustainability.certificationStandard?.trim() || null,
        materialBase: input.sustainability.materialBase?.trim() || null,
      };
      changes.push("Certificación ecológica actualizada");
    }
    if (input.mercadoLibreUrl !== undefined) {
      const safeMlUrl = validateSafeMercadoLibreUrl(input.mercadoLibreUrl);
      product.mercadoLibreUrl = safeMlUrl;
      product.mercadoLibreEnabled =
        input.mercadoLibreEnabled !== undefined
          ? Boolean(input.mercadoLibreEnabled) && Boolean(safeMlUrl)
          : Boolean(safeMlUrl);
      changes.push(
        safeMlUrl
          ? "Enlace de Mercado Libre configurado"
          : "Enlace de Mercado Libre removido",
      );
    } else if (input.mercadoLibreEnabled !== undefined) {
      product.mercadoLibreEnabled =
        Boolean(input.mercadoLibreEnabled) && Boolean(product.mercadoLibreUrl);
      changes.push(
        `Botón Mercado Libre: ${product.mercadoLibreEnabled ? "Habilitado" : "Deshabilitado"}`,
      );
    }

    const variant = input.variantId
      ? product.variants.find((v) => v.id === input.variantId)
      : product.variants[0];

    if (input.variants && input.variants.length > 0) {
      const baseStockVar =
        product.variants.find((v) =>
          db.inventoryLevels.some((l) => l.variantId === v.id),
        ) ?? product.variants[0];
      const baseStockVarId = baseStockVar?.id ?? null;
      const defaultImg =
        product.images[0]?.url ?? "/images/products/quavite-chrome-1.webp";

      const nextVariants: EnterpriseVariant[] = [];
      const usedSkusInProduct = new Set<string>();

      for (let i = 0; i < input.variants.length; i++) {
        const item = input.variants[i]!;
        const existingVar = item.id
          ? product.variants.find((v) => v.id === item.id)
          : undefined;
        const cleanTitle = escapeHtmlText(
          item.title.trim() || `Tamaño / Opción ${i + 1}`,
        );
        let cleanSku = (
          item.sku?.trim() ||
          existingVar?.sku ||
          `${product.reference}-T${i + 1}`
        ).toUpperCase();
        if (usedSkusInProduct.has(cleanSku)) {
          cleanSku = `${cleanSku}-${i + 1}`;
        }
        // Check duplicate SKU in other products
        const dupOtherProduct = db.products.some(
          (p) =>
            p.id !== product.id &&
            p.variants.some((v) => v.sku.toUpperCase() === cleanSku),
        );
        if (dupOtherProduct) {
          cleanSku = `${product.reference}-${cleanSku}`;
        }
        usedSkusInProduct.add(cleanSku);

        const price = Math.max(100, Number(item.sellingPrice) || 1000);
        const cost = Math.max(0, Number(item.purchaseCost) || 0);
        const compare =
          item.compareAtPrice && Number(item.compareAtPrice) > price
            ? Number(item.compareAtPrice)
            : null;
        const margin =
          price > 0
            ? Number((((price - cost) / price) * 100).toFixed(2))
            : 0;
        const unitsPerPack = Math.max(1, Number(item.unitsPerPack) || 1);
        const stockUnitLabel = escapeHtmlText(
          item.stockUnitLabel?.trim() || existingVar?.stockUnitLabel || "unidad",
        );

        if (existingVar) {
          const oldSku = existingVar.sku;
          existingVar.sku = cleanSku;
          existingVar.title = cleanTitle;
          existingVar.selectedOptions = [{ name: "Presentación", value: cleanTitle }];
          existingVar.sellingPrice = price;
          existingVar.purchaseCost = cost;
          existingVar.costIncomplete = cost === 0;
          existingVar.compareAtPrice = compare;
          existingVar.profitMarginPercent = margin;
          existingVar.stockUnitLabel = stockUnitLabel;
          existingVar.unitsPerPack = unitsPerPack;
          if (existingVar.id !== baseStockVarId && !existingVar.baseStockVariantId) {
            existingVar.baseStockVariantId = baseStockVarId;
          }
          for (const lvl of db.inventoryLevels) {
            if (lvl.variantId === existingVar.id || lvl.sku === oldSku) {
              lvl.sku = cleanSku;
              if (lvl.variantId === existingVar.id) {
                lvl.unitCost = cost;
              }
            }
          }
          nextVariants.push(existingVar);
        } else {
          const newVarId = `var-${crypto.randomUUID().slice(0, 8)}`;
          nextVariants.push({
            id: newVarId,
            productId: product.id,
            sku: cleanSku,
            barcode: null,
            supplierSku: cleanSku,
            title: cleanTitle,
            selectedOptions: [{ name: "Presentación", value: cleanTitle }],
            purchaseCost: cost,
            costIncomplete: cost === 0,
            sellingPrice: price,
            compareAtPrice: compare,
            promotionalPrice: null,
            profitMarginPercent: margin,
            currencyCode: "COP",
            weightGrams: 500 * unitsPerPack,
            dimensionsCm: { length: 14, width: 9, height: 16 },
            requiresShipping: true,
            availableForSale: true,
            imageUrl: defaultImg,
            stockUnitLabel,
            unitsPerPack,
            baseStockVariantId: baseStockVarId,
          });
        }
      }

      // Ensure the base stock variant is never orphaned if the user deleted its row
      if (
        baseStockVarId &&
        !nextVariants.some((v) => v.id === baseStockVarId) &&
        nextVariants[0]
      ) {
        const newBaseId = nextVariants[0].id;
        nextVariants[0].baseStockVariantId = null;
        for (const v of nextVariants.slice(1)) {
          if (v.baseStockVariantId === baseStockVarId) {
            v.baseStockVariantId = newBaseId;
          }
        }
        for (const lvl of db.inventoryLevels) {
          if (lvl.variantId === baseStockVarId) {
            lvl.variantId = newBaseId;
            lvl.sku = nextVariants[0].sku;
            lvl.unitCost = nextVariants[0].purchaseCost;
          }
        }
      }

      product.variants = nextVariants;
      product.options = [
        { name: "Presentación", values: nextVariants.map((v) => v.title) },
      ];
      if (product.productType !== "REPLACEMENT_PART") {
        product.productType = nextVariants.length > 1 ? "VARIABLE" : "SIMPLE";
      }
      changes.push(
        `Tamaños/presentaciones actualizados (${nextVariants.map((v) => `${v.title}: $${v.sellingPrice.toLocaleString("es-CO")}`).join(", ")})`,
      );
    } else if (variant) {
      if (input.presentationTitle && input.presentationTitle.trim() !== variant.title) {
        changes.push(`Presentación (${variant.sku}): "${variant.title}" → "${input.presentationTitle.trim()}"`);
        variant.title = escapeHtmlText(input.presentationTitle.trim());
        variant.selectedOptions = [{ name: "Presentación", value: variant.title }];
      }
      if (input.stockUnitLabel && input.stockUnitLabel.trim() !== variant.stockUnitLabel) {
        changes.push(
          `Unidad (${variant.sku}): "${variant.stockUnitLabel}" → "${input.stockUnitLabel.trim()}"`,
        );
        variant.stockUnitLabel = escapeHtmlText(input.stockUnitLabel.trim());
      }
      if (input.sku && input.sku.trim().toUpperCase() !== variant.sku) {
        const nextSku = input.sku.trim().toUpperCase();
        const dup = db.products.some((p) =>
          p.variants.some((v) => v.id !== variant.id && v.sku.toUpperCase() === nextSku),
        );
        if (dup) throw new Error(`El SKU '${nextSku}' ya existe en el catálogo.`);
        changes.push(`SKU: ${variant.sku} → ${nextSku}`);
        const oldSku = variant.sku;
        variant.sku = nextSku;
        for (const lvl of db.inventoryLevels) {
          if (lvl.variantId === variant.id || lvl.sku === oldSku) {
            lvl.sku = nextSku;
          }
        }
      }
      if (input.sellingPrice !== undefined && input.sellingPrice > 0) {
        if (input.sellingPrice !== variant.sellingPrice) {
          changes.push(
            `Precio (${variant.sku}): $${variant.sellingPrice.toLocaleString("es-CO")} → $${input.sellingPrice.toLocaleString("es-CO")} COP`,
          );
        }
        variant.sellingPrice = input.sellingPrice;
      }
      if (input.purchaseCost !== undefined && input.purchaseCost >= 0) {
        if (input.purchaseCost !== variant.purchaseCost) {
          changes.push(
            `Costo (${variant.sku}): $${variant.purchaseCost.toLocaleString("es-CO")} → $${input.purchaseCost.toLocaleString("es-CO")} COP`,
          );
        }
        variant.purchaseCost = input.purchaseCost;
        variant.costIncomplete = input.purchaseCost === 0;
        for (const lvl of db.inventoryLevels) {
          if (lvl.variantId === variant.id) {
            lvl.unitCost = input.purchaseCost;
          }
        }
      }
      if (input.compareAtPrice !== undefined) {
        const prevCompare = variant.compareAtPrice ?? null;
        const nextCompare = input.compareAtPrice ?? null;
        if (prevCompare !== nextCompare) {
          const prevLabel = prevCompare ? `$${prevCompare.toLocaleString("es-CO")} COP` : "Sin oferta";
          const nextLabel = nextCompare ? `$${nextCompare.toLocaleString("es-CO")} COP` : "Sin oferta";
          changes.push(`Oferta Precio Antes (${variant.sku}): ${prevLabel} → ${nextLabel}`);
        }
        variant.compareAtPrice = input.compareAtPrice;
      }
      variant.profitMarginPercent =
        variant.sellingPrice > 0
          ? Number(
              (((variant.sellingPrice - variant.purchaseCost) / variant.sellingPrice) * 100).toFixed(
                2,
              ),
            )
          : 0;
      product.options = [
        { name: "Presentación", values: product.variants.map((v) => v.title) },
      ];
    }

    product.updatedAt = new Date().toISOString();

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "PRODUCT_UPDATED",
      entityType: "Product",
      entityId: product.id,
      summary: `Producto ${product.reference} actualizado. ${changes.join(" · ") || "Sin cambios estructurales"}`,
    });
    outbox.emit("inventory.updated", { productId: product.id });

    return product;
  });
}

function isTestSkuOrReference(value?: string | null): boolean {
  if (!value) return false;
  const upper = value.trim().toUpperCase();
  return (
    upper.startsWith("TEST-") ||
    upper.startsWith("TEST_") ||
    upper === "PROD-TEST-1500" ||
    upper === "VAR-TEST-1500" ||
    upper.includes("TEST-MP") ||
    upper.includes("TEST-WMP")
  );
}

function isTestCatalogProduct(prod: {
  id?: string;
  reference?: string;
  title?: string;
  handle?: string;
  variants?: Array<{ id?: string; sku?: string; title?: string; sellingPrice?: number }>;
}): boolean {
  if (
    isTestSkuOrReference(prod.id) ||
    isTestSkuOrReference(prod.reference) ||
    isTestSkuOrReference(prod.handle) ||
    (prod.id ?? "").toLowerCase().startsWith("prod-test") ||
    (prod.title ?? "").toLowerCase().includes("prueba")
  ) {
    return true;
  }
  return (prod.variants ?? []).some(
    (v) =>
      isTestSkuOrReference(v.id) ||
      isTestSkuOrReference(v.sku) ||
      (v.id ?? "").toLowerCase().startsWith("var-test"),
  );
}

function isTestOrderRecord(ord: Order): boolean {
  if (
    ord.orderNumber === "ORD-2026-000008" ||
    ord.orderNumber === "ORD-2026-000002" ||
    ((ord.total ?? 0) > 0 && (ord.total ?? 0) <= 5000)
  ) {
    return true;
  }
  const hasTestItem = ord.items.some(
    (it) =>
      isTestSkuOrReference(it.productId) ||
      isTestSkuOrReference(it.variantId) ||
      isTestSkuOrReference(it.sku) ||
      (it.productId ?? "").toLowerCase().startsWith("prod-test") ||
      (it.variantId ?? "").toLowerCase().startsWith("var-test") ||
      (it.productTitle ?? "").toLowerCase().includes("prueba") ||
      ((it.unitPriceSnapshot ?? 0) > 0 && (it.unitPriceSnapshot ?? 0) <= 2000),
  );
  const hasTestAlloc = ord.allocations.some(
    (al) =>
      isTestSkuOrReference(al.variantId) ||
      isTestSkuOrReference(al.sku) ||
      (al.variantId ?? "").toLowerCase().startsWith("var-test"),
  );
  return hasTestItem || hasTestAlloc;
}

export async function deleteCatalogProduct(input: {
  productId: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const idx = db.products.findIndex((p) => p.id === input.productId);
    if (idx === -1) {
      // Handle orphaned inventoryLevels whose catalog product was already removed or skipped
      const targetUpper = input.productId.trim().toUpperCase();
      const orphanLevels = db.inventoryLevels.filter(
        (l) =>
          l.productId === input.productId ||
          l.id === input.productId ||
          l.variantId === input.productId ||
          l.sku.toUpperCase() === targetUpper,
      );
      if (orphanLevels.length === 0) {
        throw new Error("Producto no encontrado.");
      }

      const orphanVariantIds = new Set(orphanLevels.map((l) => l.variantId));
      const orphanSkus = new Set(orphanLevels.map((l) => l.sku.toUpperCase()));
      const deletedStockTotal = orphanLevels.reduce((acc, l) => acc + l.onHand, 0);

      for (const ord of db.orders) {
        for (const alloc of ord.allocations) {
          if (
            orphanVariantIds.has(alloc.variantId) ||
            orphanSkus.has(alloc.sku.toUpperCase())
          ) {
            alloc.status = "RELEASED";
          }
        }
      }
      db.inventoryLevels = db.inventoryLevels.filter(
        (l) =>
          l.productId !== input.productId &&
          l.id !== input.productId &&
          !orphanVariantIds.has(l.variantId) &&
          !orphanSkus.has(l.sku.toUpperCase()),
      );

      const refSku = orphanLevels[0]?.sku ?? input.productId;
      outbox.audit({
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        action: "PRODUCT_DELETED",
        entityType: "Product",
        entityId: input.productId,
        summary: `Stock huérfano / de prueba [${refSku}] eliminado definitivamente del inventario (${deletedStockTotal} uds retiradas).`,
      });
      outbox.emit("inventory.updated", { deletedProductId: input.productId });
      return { deletedId: input.productId, reference: refSku };
    }

    const prod = db.products[idx];
    const variantIds = prod.variants.map((v) => v.id);
    const variantSkus = new Set(prod.variants.map((v) => v.sku.toUpperCase()));
    const isTestProd = isTestCatalogProduct(prod) || input.actorRole === "OWNER";

    // Reconcile any stale committed/reserved counters if no active non-cancelled order holds them,
    // or auto-release allocations if this is a test product (e.g. TEST-MP-1500).
    for (const lvl of db.inventoryLevels) {
      if (
        lvl.productId === prod.id ||
        variantIds.includes(lvl.variantId) ||
        variantSkus.has(lvl.sku.toUpperCase())
      ) {
        if (isTestProd) {
          lvl.committed = 0;
          lvl.reserved = 0;
        } else if (lvl.committed > 0 || lvl.reserved > 0) {
          const activeOrderHoldsStock = db.orders.some(
            (ord) =>
              ord.status !== "cancelled" &&
              ord.fulfillmentLifecycleStatus !== "CANCELLED" &&
              !isTestOrderRecord(ord) &&
              ord.allocations.some(
                (al) =>
                  (al.variantId === lvl.variantId ||
                    al.sku.toUpperCase() === lvl.sku.toUpperCase()) &&
                  (al.status === "COMMITTED" || al.status === "RESERVED"),
              ),
          );
          if (!activeOrderHoldsStock) {
            lvl.available += lvl.committed + lvl.reserved;
            lvl.committed = 0;
            lvl.reserved = 0;
            recomputeAndValidateInventoryLevel(lvl);
          }
        }
      }
    }

    if (isTestProd) {
      for (const ord of db.orders) {
        for (const alloc of ord.allocations) {
          if (
            variantIds.includes(alloc.variantId) ||
            variantSkus.has(alloc.sku.toUpperCase())
          ) {
            alloc.status = "RELEASED";
          }
        }
      }
      for (const res of db.reservations) {
        if (variantIds.includes(res.variantId) && res.status === "ACTIVE") {
          res.status = "RELEASED";
        }
      }
    }

    const hasCommitted =
      !isTestProd &&
      db.inventoryLevels.some(
        (l) => variantIds.includes(l.variantId) && (l.committed > 0 || l.reserved > 0),
      );
    if (hasCommitted) {
      throw new Error(
        `No se puede eliminar ${prod.reference} porque tiene unidades reservadas o comprometidas en pedidos activos. Cancela o despacha primero el pedido asociado, o archiva el producto.`,
      );
    }

    // Preserve historical sales integrity for real active products on first delete attempt;
    // if the product is a test product, already ARCHIVED, or only referenced in cancelled/test orders,
    // allow full permanent deletion of both the product and its inventory levels.
    const usedInActiveHistoricalOrder =
      !isTestProd &&
      prod.status !== "ARCHIVED" &&
      db.orders.some(
        (ord) =>
          ord.status !== "cancelled" &&
          ord.fulfillmentLifecycleStatus !== "CANCELLED" &&
          !isTestOrderRecord(ord) &&
          ord.items.some(
            (it) => it.productId === prod.id || variantIds.includes(it.variantId),
          ),
      );
    if (usedInActiveHistoricalOrder) {
      prod.status = "ARCHIVED";
      prod.updatedAt = new Date().toISOString();
      for (const v of prod.variants) {
        v.availableForSale = false;
      }
      db.inventoryLevels = db.inventoryLevels.filter(
        (l) =>
          l.productId !== prod.id &&
          !variantIds.includes(l.variantId) &&
          !variantSkus.has(l.sku.toUpperCase()),
      );
      outbox.audit({
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        action: "PRODUCT_ARCHIVED_HISTORICAL_SALES",
        entityType: "Product",
        entityId: prod.id,
        summary: `Producto ${prod.reference} ("${prod.title}") tiene ventas históricas activas; se archivó (ARCHIVED) y se retiró su stock activo conservando trazabilidad de pedidos.`,
      });
      outbox.emit("inventory.updated", { archivedProductId: prod.id });
      return { deletedId: prod.id, reference: prod.reference, archivedInstead: true };
    }

    const deletedSkus = prod.variants
      .map((v) => `${v.sku} ($${v.sellingPrice.toLocaleString("es-CO")} COP)`)
      .join(", ");
    const deletedStockTotal = db.inventoryLevels
      .filter(
        (l) =>
          l.productId === prod.id ||
          variantIds.includes(l.variantId) ||
          variantSkus.has(l.sku.toUpperCase()),
      )
      .reduce((acc, l) => acc + l.available, 0);

    db.products.splice(idx, 1);
    db.inventoryLevels = db.inventoryLevels.filter(
      (l) =>
        l.productId !== prod.id &&
        !variantIds.includes(l.variantId) &&
        !variantSkus.has(l.sku.toUpperCase()),
    );

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "PRODUCT_DELETED",
      entityType: "Product",
      entityId: prod.id,
      summary: `Producto ${prod.reference} ("${prod.title}") eliminado del catálogo · Variantes: [${deletedSkus}] · Stock retirado: ${deletedStockTotal} uds.`,
    });
    outbox.emit("inventory.updated", { deletedProductId: prod.id });

    return { deletedId: prod.id, reference: prod.reference };
  });
}

export async function createWarehouseRecord(input: {
  code: string;
  name: string;
  address: string;
  city: string;
  department: string;
  priority: number;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const cleanCode = input.code.trim().toUpperCase();
    if (!cleanCode) throw new Error("El código de bodega es obligatorio (ej. BAQ-01).");
    if (db.warehouses.some((w) => w.code.toUpperCase() === cleanCode)) {
      throw new Error(`Ya existe una bodega con el código ${cleanCode}.`);
    }

    const now = new Date().toISOString();
    const wh = {
      id: `wh-${cleanCode.toLowerCase()}`,
      code: cleanCode,
      name: input.name.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      department: input.department.trim(),
      country: "Colombia",
      status: "ACTIVE" as const,
      priority: Math.max(1, input.priority),
      storageLocations: ["A-01-01", "A-01-02"],
      fulfillmentCapabilities: ["PICK_PACK", "NATIONAL_DISPATCH"],
      createdAt: now,
      updatedAt: now,
    };
    db.warehouses.push(wh);

    // Initialize 0-stock InventoryLevel records for physical variants in this new warehouse
    for (const prod of db.products) {
      for (const v of prod.variants) {
        const isBundle = prod.bundleComponents.some((b) => b.bundleVariantId === v.id);
        if (isBundle) continue;
        db.inventoryLevels.push({
          id: `inv-${wh.id}-${v.id}`,
          variantId: v.id,
          productId: prod.id,
          sku: v.sku,
          warehouseId: wh.id,
          locationCode: "A-01-01",
          onHand: 0,
          available: 0,
          committed: 0,
          unavailable: 0,
          reserved: 0,
          damaged: 0,
          qualityControl: 0,
          safetyStock: 0,
          incoming: 0,
          reorderPoint: 10,
          reorderQuantity: 25,
          unitCost: v.purchaseCost,
          updatedAt: now,
        });
      }
    }

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "WAREHOUSE_CREATED",
      entityType: "Warehouse",
      entityId: wh.id,
      summary: `Bodega [${wh.code}] ${wh.name} (${wh.city}) creada con prioridad #${wh.priority}.`,
    });

    return wh;
  });
}

export async function deleteWarehouseRecord(input: {
  warehouseId: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const wh = db.warehouses.find((w) => w.id === input.warehouseId);
    if (!wh) throw new Error("Bodega no encontrada.");

    const hasStock = db.inventoryLevels.some(
      (l) => l.warehouseId === wh.id && (l.onHand > 0 || l.incoming > 0),
    );
    if (hasStock) {
      throw new Error(
        `No se puede eliminar la bodega ${wh.code} porque aún tiene inventario físico o entrante. Transfiere o ajusta a 0 el stock primero.`,
      );
    }

    db.warehouses = db.warehouses.filter((w) => w.id !== wh.id);
    db.inventoryLevels = db.inventoryLevels.filter((l) => l.warehouseId !== wh.id);

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "WAREHOUSE_DELETED",
      entityType: "Warehouse",
      entityId: wh.id,
      summary: `Bodega [${wh.code}] ${wh.name} eliminada del sistema.`,
    });

    return { deletedId: wh.id };
  });
}

export async function createSupplierRecord(input: {
  code: string;
  companyName: string;
  contactPerson: string;
  email: string;
  telephone: string;
  city: string;
  country: string;
  leadTimeDays: number;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const cleanCode = input.code.trim().toUpperCase();
    if (db.suppliers.some((s) => s.code.toUpperCase() === cleanCode)) {
      throw new Error(`El proveedor con código ${cleanCode} ya existe.`);
    }

    const sup = {
      id: `sup-${crypto.randomUUID().slice(0, 8)}`,
      code: cleanCode,
      companyName: input.companyName.trim(),
      contactPerson: input.contactPerson.trim(),
      email: input.email.trim(),
      telephone: input.telephone.trim(),
      address: input.city.trim(),
      city: input.city.trim(),
      country: input.country.trim() || "Colombia",
      currency: "COP",
      leadTimeDays: Math.max(1, input.leadTimeDays),
      purchaseConditions: "Condiciones comerciales estándar Quavite.",
      status: "ACTIVE" as const,
      createdAt: new Date().toISOString(),
    };
    db.suppliers.unshift(sup);

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "SUPPLIER_CREATED",
      entityType: "Supplier",
      entityId: sup.id,
      summary: `Proveedor [${sup.code}] ${sup.companyName} registrado en el directorio.`,
    });

    return sup;
  });
}

export async function deleteSupplierRecord(input: {
  supplierId: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const sup = db.suppliers.find((s) => s.id === input.supplierId);
    if (!sup) throw new Error("Proveedor no encontrado.");
    db.suppliers = db.suppliers.filter((s) => s.id !== sup.id);

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "SUPPLIER_DELETED",
      entityType: "Supplier",
      entityId: sup.id,
      summary: `Proveedor [${sup.code}] ${sup.companyName} eliminado.`,
    });
    return { deletedId: sup.id };
  });
}

export async function createOrUpdateCustomerRecord(input: {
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
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const cleanEmail = input.email.trim().toLowerCase();
    let cust = db.customers.find((c) => c.email.toLowerCase() === cleanEmail);
    const now = new Date().toISOString();
    const isWholesale = input.documentType === "NIT" || Boolean(input.companyName?.trim());

    const addr: CustomerAddress = {
      id: `addr-${crypto.randomUUID().slice(0, 6)}`,
      label: "Principal",
      recipient: `${input.firstName.trim()} ${input.lastName.trim()}`,
      phone: input.phone.trim(),
      addressLine1: input.addressLine1.trim(),
      city: input.city.trim(),
      department: input.department.trim(),
      country: "Colombia",
      isDefault: true,
    };

    if (!cust) {
      cust = {
        id: `cust-${crypto.randomUUID().slice(0, 8)}`,
        email: cleanEmail,
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        phone: input.phone.trim(),
        documentType: input.documentType,
        documentNumber: input.documentNumber.trim(),
        companyName: input.companyName?.trim() || null,
        isWholesale,
        marketingConsent: true,
        whatsappConsent: true,
        tags: isWholesale ? ["B2B HORECA"] : ["Cliente Directo"],
        segments: [input.department.trim()],
        internalNotes: null,
        totalOrders: 0,
        totalSpentCop: 0,
        addresses: [addr],
        createdAt: now,
        updatedAt: now,
      };
      db.customers.unshift(cust);
    } else {
      cust.firstName = input.firstName.trim();
      cust.lastName = input.lastName.trim();
      cust.phone = input.phone.trim();
      cust.documentType = input.documentType;
      cust.documentNumber = input.documentNumber.trim();
      cust.companyName = input.companyName?.trim() || null;
      cust.isWholesale = isWholesale;
      cust.addresses = [addr, ...cust.addresses.slice(0, 2)];
      cust.updatedAt = now;
    }

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "CUSTOMER_UPSERTED",
      entityType: "Customer",
      entityId: cust.id,
      summary: `Ficha CRM de cliente ${cust.firstName} ${cust.lastName} (${cust.documentType} ${cust.documentNumber}) guardada.`,
    });

    return cust;
  });
}

export function computeEffectiveCustomerTier(c: {
  tierOverride?: "PRO" | "NORMAL" | "INTERESADO" | null;
  customerTier?: "PRO" | "NORMAL" | "INTERESADO";
  totalOrders?: number;
  totalSpentCop?: number;
}): "PRO" | "NORMAL" | "INTERESADO" {
  if (c.tierOverride === "PRO" || c.tierOverride === "NORMAL" || c.tierOverride === "INTERESADO") {
    return c.tierOverride;
  }
  if ((c.totalOrders ?? 0) >= 2 || (c.totalSpentCop ?? 0) >= 300000) {
    return "PRO";
  }
  if ((c.totalOrders ?? 0) >= 1) {
    return "NORMAL";
  }
  return "INTERESADO";
}

export function computeEffectiveCustomerOrigin(c: {
  customerOrigin?: "COMPRADOR_TIENDA" | "FORMULARIO_WEB" | "COMPRADOR_Y_FORMULARIO" | "MANUAL_ADMIN";
  leadFormDetails?: unknown | null;
  tags?: string[];
  internalNotes?: string | null;
  totalOrders?: number;
}): "COMPRADOR_TIENDA" | "FORMULARIO_WEB" | "COMPRADOR_Y_FORMULARIO" | "MANUAL_ADMIN" {
  const hasForm =
    Boolean(c.leadFormDetails) ||
    (c.tags ?? []).includes("FORMULARIO_WEB") ||
    (c.tags ?? []).includes("B2B_PROVEEDOR") ||
    (c.internalNotes ?? "").includes("[B2B-");
  const hasPurchase = (c.totalOrders ?? 0) > 0;
  if (hasPurchase && hasForm) return "COMPRADOR_Y_FORMULARIO";
  if (hasPurchase) return "COMPRADOR_TIENDA";
  if (hasForm) return "FORMULARIO_WEB";
  return c.customerOrigin ?? "MANUAL_ADMIN";
}

export async function updateCustomerTierRecord(input: {
  customerId: string;
  tier: "PRO" | "NORMAL" | "INTERESADO" | "AUTO";
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const cust = db.customers.find((c) => c.id === input.customerId);
    if (!cust) throw new Error("Cliente no encontrado en el CRM.");

    if (input.tier === "AUTO") {
      cust.tierOverride = null;
    } else {
      cust.tierOverride = input.tier;
    }
    cust.customerTier = computeEffectiveCustomerTier(cust);
    cust.customerOrigin = computeEffectiveCustomerOrigin(cust);
    cust.updatedAt = new Date().toISOString();

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "CUSTOMER_TIER_UPDATED",
      entityType: "Customer",
      entityId: cust.id,
      summary: `Nivel de cliente ${cust.firstName} ${cust.lastName} (${cust.email}) actualizado a ${cust.customerTier} (${input.tier === "AUTO" ? "Cálculo Automático" : "Asignación Manual"}).`,
    });

    return cust;
  });
}

export async function deleteCustomerRecord(input: {
  customerId: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const cust = db.customers.find((c) => c.id === input.customerId);
    if (!cust) throw new Error("Cliente no encontrado.");
    // Soft-delete only: keep customer record permanently in PostgreSQL DB so it can always be recovered
    const nowIso = new Date().toISOString();
    cust.archived = true;
    cust.archivedAt = nowIso;
    cust.updatedAt = nowIso;

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "CUSTOMER_ARCHIVED_SOFT_DELETE",
      entityType: "Customer",
      entityId: cust.id,
      summary: `Cliente ${cust.firstName} ${cust.lastName} (${cust.email}) ocultado en el panel administrativo (conservado en la base de datos PostgreSQL para recuperación).`,
    });
    return { deletedId: cust.id, archived: true };
  });
}

export async function restoreCustomerRecord(input: {
  customerId: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const cust = db.customers.find((c) => c.id === input.customerId);
    if (!cust) throw new Error("Cliente no encontrado en la base de datos.");
    const nowIso = new Date().toISOString();
    cust.archived = false;
    cust.archivedAt = null;
    cust.updatedAt = nowIso;

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "CUSTOMER_RESTORED_FROM_DB",
      entityType: "Customer",
      entityId: cust.id,
      summary: `Cliente ${cust.firstName} ${cust.lastName} (${cust.email}) recuperado desde la base de datos PostgreSQL.`,
    });
    return cust;
  });
}

export async function deleteDiscountRecord(input: {
  discountId: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const disc = db.discounts.find((d) => d.id === input.discountId);
    if (!disc) throw new Error("Descuento no encontrado.");
    db.discounts = db.discounts.filter((d) => d.id !== disc.id);

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "DISCOUNT_DELETED",
      entityType: "Discount",
      entityId: disc.id,
      summary: `Código promocional ${disc.code} eliminado.`,
    });
    return { deletedId: disc.id };
  });
}

export async function deleteOrderRecord(input: {
  orderId: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const ord = db.orders.find(
      (o) => o.id === input.orderId || o.orderNumber === input.orderId,
    );
    if (!ord) {
      return { deletedId: input.orderId, alreadyDeleted: true };
    }

    const isTestOrd = isTestOrderRecord(ord) || input.actorRole === "OWNER";
    const isAlreadyCancelled =
      ord.status === "cancelled" ||
      ord.fulfillmentStatus === "cancelled" ||
      ord.fulfillmentLifecycleStatus === "CANCELLED";

    // Protect active (non-cancelled, non-test) historical orders that have financial payments,
    // shipments, or completed fulfillment from accidental physical deletion by non-OWNER roles.
    // Test orders (e.g. TEST-MP-1500 / $1.500 COP), OWNER deletions, and orders already cancelled
    // via "Cancelar y Liberar Stock" can be physically deleted.
    const hasHistoricalFinancialOrFulfillmentRecord =
      !isTestOrd &&
      !isAlreadyCancelled &&
      (ord.paymentStatus === "paid" ||
        ord.paymentStatus === "partially_paid" ||
        ord.paymentStatus === "refunded" ||
        ord.paymentStatus === "partially_refunded" ||
        ord.fulfillmentStatus === "shipped" ||
        ord.fulfillmentStatus === "delivered" ||
        db.shipments.some((s) => s.orderId === ord.id));

    if (hasHistoricalFinancialOrFulfillmentRecord) {
      throw new Error(
        `El pedido histórico ${ord.orderNumber} tiene pagos, despachos o movimientos contables asociados y no puede eliminarse físicamente mientras esté activo. Primero pulsa "Cancelar y Liberar Stock" y luego podrás eliminarlo.`,
      );
    }

    // Release any reserved/committed stock first if not yet fulfilled
    for (const alloc of ord.allocations) {
      if (alloc.status === "RESERVED" || alloc.status === "COMMITTED") {
        const level =
          db.inventoryLevels.find(
            (l) =>
              (l.variantId === alloc.variantId ||
                l.sku.toUpperCase() === alloc.sku.toUpperCase()) &&
              l.warehouseId === alloc.warehouseId,
          ) ??
          db.inventoryLevels.find(
            (l) =>
              l.variantId === alloc.variantId ||
              l.sku.toUpperCase() === alloc.sku.toUpperCase(),
          );
        if (level) {
          if (alloc.status === "RESERVED") {
            level.reserved = Math.max(0, level.reserved - alloc.quantity);
          } else {
            level.committed = Math.max(0, level.committed - alloc.quantity);
          }
          level.available = Math.max(0, level.available + alloc.quantity);
          level.damaged = Math.max(0, level.damaged);
          level.qualityControl = Math.max(0, level.qualityControl);
          level.safetyStock = Math.max(0, level.safetyStock);
          level.incoming = Math.max(0, level.incoming);
          recomputeAndValidateInventoryLevel(level, true);
        }
      }
    }

    for (const res of db.reservations) {
      if (res.orderId === ord.id && (res.status === "ACTIVE" || res.status === "COMMITTED")) {
        res.status = "RELEASED";
      }
    }

    db.orders = db.orders.filter((o) => o.id !== ord.id);
    db.shipments = db.shipments.filter((s) => s.orderId !== ord.id);
    db.returns = db.returns.filter((r) => r.orderId !== ord.id);
    const removedPaymentRefs = db.payments
      .filter((p) => p.orderId === ord.id || p.reference === ord.paymentTransactionRef)
      .map((p) => p.externalTransactionId)
      .filter((v): v is string => Boolean(v));
    if (isTestOrd) {
      db.payments = db.payments.filter(
        (p) => p.orderId !== ord.id && p.reference !== ord.paymentTransactionRef,
      );
    }

    const extRefNote = [ord.externalProviderRef, ...removedPaymentRefs]
      .filter(Boolean)
      .join(", ");
    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "ORDER_DELETED",
      entityType: "Order",
      entityId: ord.id,
      summary: `Pedido ${ord.orderNumber} (${ord.customerName})${extRefNote ? ` [ref: ${extRefNote}]` : ""} eliminado permanentemente y stock liberado.`,
    });
    return { deletedId: ord.id };
  });
}

/**
 * Resets operational tables (orders, customers, shipments, returns, transfers, POs)
 * to empty while keeping the catalog & warehouse structure intact, recording the reset in AuditLog.
 */
export async function clearOperationalData(input: {
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    // Restore any stock consumed by fulfilled demo orders before clearing them
    for (const ord of db.orders) {
      for (const alloc of ord.allocations) {
        if (alloc.status === "FULFILLED") {
          const level = db.inventoryLevels.find(
            (l) => l.variantId === alloc.variantId && l.warehouseId === alloc.warehouseId,
          );
          if (level) {
            level.available += alloc.quantity;
          }
        }
      }
    }

    db.orders = [];
    db.payments = [];
    db.webhookEvents = [];
    db.abandonedCarts = [];
    db.unsubscribedEmails = [];
    db.customers = [];
    db.shipments = [];
    db.returns = [];
    db.reviews = [];
    db.stockTransfers = [];
    db.purchaseOrders = [];
    db.reservations = [];
    db.inventoryMovements = [];
    db.notifications = [];
    db.processedIdempotencyKeys = [];
    db.sequences = {
      ...db.sequences,
      MOV: 0,
      PO: 0,
      TRF: 0,
      ORD: 0,
      SHP: 0,
      RMA: 0,
    };

    for (const level of db.inventoryLevels) {
      level.available += level.committed + level.reserved;
      level.committed = 0;
      level.reserved = 0;
      level.incoming = 0;
      recomputeAndValidateInventoryLevel(level);
    }

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "OPERATIONAL_DATA_CLEARED",
      entityType: "System",
      entityId: "all-operational-tables",
      summary: `Tablas operativas (Pedidos, Pagos, Webhooks, Carritos Abandonados, Clientes, Envíos, Devoluciones, Traslados, Órdenes de Compra) reiniciadas en cero por ${input.actorEmail}.`,
    });
  });
}

/**
 * 12. CASH ON DELIVERY (CONTRA ENTREGA) REJECTED-ORDER CONTROLS & COORDINADORA WORKFLOW
 */
export async function confirmCodOrderBeforeDispatch(input: {
  orderId: string;
  confirmationStatus: "CONFIRMED_BY_CUSTOMER" | "CONFIRMED_MANUAL_ADMIN" | "CONFIRMATION_REJECTED";
  channel?: "MANUAL_ADMIN" | "WHATSAPP_MANUAL" | "PHONE_CALL";
  carrierPortalProbabilityScore?: number | null;
  reviewNotes?: string;
  actorEmail: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const order = db.orders.find((o) => o.id === input.orderId);
    if (!order || !order.codControl) {
      throw new Error("Pedido Contra Entrega no encontrado.");
    }
    const nowIso = new Date().toISOString();
    order.codControl.confirmationStatus = input.confirmationStatus;
    order.codControl.confirmationChannel = input.channel ?? "MANUAL_ADMIN";
    order.codControl.confirmedAt = nowIso;
    order.codControl.confirmedBy = input.actorEmail;

    if (input.carrierPortalProbabilityScore !== undefined) {
      order.codControl.customerDeliveryHistory.carrierPortalProbabilityScore =
        input.carrierPortalProbabilityScore;
    }
    order.codControl.customerDeliveryHistory.reviewedByAdmin = true;
    order.codControl.customerDeliveryHistory.reviewedByEmail = input.actorEmail;
    order.codControl.customerDeliveryHistory.reviewedAt = nowIso;
    if (input.reviewNotes !== undefined) {
      order.codControl.customerDeliveryHistory.reviewNotes = input.reviewNotes.trim() || null;
    }

    if (input.confirmationStatus === "CONFIRMATION_REJECTED") {
      order.codControl.codDeliveryStatus = "REFUSED";
    } else {
      const shippingReady =
        !order.codControl.shippingPrepaymentRequired ||
        order.codControl.shippingPrepaidAmountCop >= order.shippingCost;
      order.codControl.codDeliveryStatus = shippingReady
        ? "READY_FOR_DISPATCH"
        : "AWAITING_SHIPPING_PAYMENT";
    }

    order.updatedAt = nowIso;
    order.timeline.push({
      id: `ev-${crypto.randomUUID().slice(0, 6)}`,
      type: "COD_CONFIRMATION_UPDATED",
      title: `Confirmación Contra Entrega: ${input.confirmationStatus}`,
      description: `Canal: ${order.codControl.confirmationChannel} · Estado Despacho: ${order.codControl.codDeliveryStatus}${input.reviewNotes ? ` · Notas: ${input.reviewNotes}` : ""}`,
      actor: input.actorEmail,
      createdAt: nowIso,
    });

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: "ADMIN",
      action: "COD_ORDER_CONFIRMATION",
      entityType: "Order",
      entityId: order.id,
      summary: `Confirmación de pedido Contra Entrega ${order.orderNumber} registrada (${input.confirmationStatus} → ${order.codControl.codDeliveryStatus}).`,
    });

    return order;
  });
}

export async function updateCodOrderDeliveryAndSettlement(input: {
  orderId: string;
  codDeliveryStatus: CodDeliveryLifecycleStatus;
  carrierSettlementStatus?: CodCarrierSettlementStatus;
  carrierSettlementRef?: string;
  returnCarrierCostCop?: number;
  restockReturnedGoods?: boolean;
  inspectionCondition?: "SEALED_NEW" | "DAMAGED";
  notes?: string;
  actorEmail: string;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const order = db.orders.find((o) => o.id === input.orderId);
    if (!order || !order.codControl) {
      throw new Error("Pedido Contra Entrega no encontrado.");
    }

    const nowIso = new Date().toISOString();
    const prevDeliveryStatus = order.codControl.codDeliveryStatus;
    order.codControl.codDeliveryStatus = input.codDeliveryStatus;

    if (input.returnCarrierCostCop !== undefined && input.returnCarrierCostCop >= 0) {
      order.codControl.returnCarrierCostCop = Math.round(input.returnCarrierCostCop);
    }

    if (input.carrierSettlementStatus) {
      order.codControl.carrierSettlementStatus = input.carrierSettlementStatus;
      if (input.carrierSettlementStatus === "SETTLEMENT_RECEIVED_BY_MERCHANT") {
        order.codControl.carrierSettledAt = nowIso;
        order.codControl.carrierSettlementRef =
          input.carrierSettlementRef?.trim() || `LIQ-COORD-${order.orderNumber}`;
      }
    }

    // Handle COD collection confirmed
    if (input.codDeliveryStatus === "COD_COLLECTION_CONFIRMED") {
      order.paymentStatus = "paid";
      order.paymentLifecycleStatus = "APPROVED";
      order.status = "completed";
      order.fulfillmentStatus = "delivered";
      order.fulfillmentLifecycleStatus = "DELIVERED";
      order.paidAmountCop = order.total;
      order.remainingBalanceOnDeliveryCop = 0;
      order.codControl.paidAmountCop = order.total;
      order.codControl.remainingBalanceOnDeliveryCop = 0;
      if (order.codControl.carrierSettlementStatus === "COLLECTION_PENDING") {
        order.codControl.carrierSettlementStatus =
          "COLLECTED_BY_CARRIER_SETTLEMENT_PENDING";
      }
    } else if (input.codDeliveryStatus === "DELIVERED") {
      order.fulfillmentStatus = "delivered";
      order.fulfillmentLifecycleStatus = "DELIVERED";
    } else if (input.codDeliveryStatus === "IN_TRANSIT") {
      order.fulfillmentStatus = "shipped";
      order.fulfillmentLifecycleStatus = "SHIPPED";
    } else if (
      input.codDeliveryStatus === "RETURNED" &&
      input.restockReturnedGoods &&
      !order.codControl.returnRestockApproved
    ) {
      // Restock returned products ONLY after physical receipt and inspection approval
      const cond = input.inspectionCondition ?? "SEALED_NEW";
      for (const alloc of order.allocations) {
        const level = db.inventoryLevels.find(
          (l) => l.variantId === alloc.variantId && l.warehouseId === alloc.warehouseId,
        );
        if (!level) continue;
        const prevOnHand = level.onHand;
        const prevAvail = level.available;

        if (alloc.status === "COMMITTED" || alloc.status === "RESERVED") {
          level.committed = Math.max(0, level.committed - alloc.quantity);
          level.reserved = Math.max(0, level.reserved - alloc.quantity);
        }

        if (cond === "SEALED_NEW") {
          level.available += alloc.quantity;
        } else {
          level.damaged += alloc.quantity;
        }
        alloc.status = "RELEASED";
        recomputeAndValidateInventoryLevel(level);

        appendInventoryMovement(db, {
          productId: level.productId,
          variantId: level.variantId,
          sku: level.sku,
          warehouseId: level.warehouseId,
          previousOnHand: prevOnHand,
          newOnHand: level.onHand,
          previousAvailable: prevAvail,
          newAvailable: level.available,
          quantityDelta: cond === "SEALED_NEW" ? alloc.quantity : 0,
          category: cond === "SEALED_NEW" ? "RETURN_RESTOCK" : "RETURN_DAMAGED",
          reason: `Retorno físico Contra Entrega (${order.orderNumber}) recibido e inspeccionado (${cond})`,
          relatedDocumentId: order.id,
          relatedDocumentRef: order.orderNumber,
          userResponsible: input.actorEmail,
        });
      }
      order.codControl.returnRestockApproved = cond === "SEALED_NEW";
      order.codControl.returnInspectedAt = nowIso;
      order.fulfillmentLifecycleStatus = "RETURNED";
      order.fulfillmentStatus = "returned";
    }

    order.updatedAt = nowIso;
    order.timeline.push({
      id: `ev-${crypto.randomUUID().slice(0, 6)}`,
      type: `COD_${input.codDeliveryStatus}`,
      title: `Seguimiento Contra Entrega: ${prevDeliveryStatus} → ${input.codDeliveryStatus}`,
      description: `Estado Pago Cliente: ${order.paymentStatus.toUpperCase()} · Liquidación Transportadora: ${order.codControl.carrierSettlementStatus}${
        input.notes ? ` · ${input.notes}` : ""
      }`,
      actor: input.actorEmail,
      createdAt: nowIso,
    });

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: "ADMIN",
      action: "COD_DELIVERY_STATUS_UPDATED",
      entityType: "Order",
      entityId: order.id,
      summary: `Pedido Contra Entrega ${order.orderNumber}: ${prevDeliveryStatus} → ${input.codDeliveryStatus} (Liquidación: ${order.codControl.carrierSettlementStatus}).`,
    });

    return order;
  });
}

export async function updateCodWorkflowSettings(
  input: Partial<CodWorkflowSettings> & { actorEmail: string },
) {
  return commerceDb.withTransaction((db, outbox) => {
    const current: CodWorkflowSettings = db.codSettings ?? {
      preferredCodCarrier: "COORDINADORA",
      coordinadoraApiConfigured: Boolean(process.env.COORDINADORA_API_KEY?.trim()),
      automatedMessagingConfigured: false,
      requireOrderConfirmationBeforeDispatch: true,
      allowShippingPrepaymentOption: true,
      allowFullCodWithoutAdvance: true,
      defaultRequireShippingAdvanceForCod: false,
      cancellationAndAdvanceRefundPolicy:
        "Si el pedido se cancela antes del despacho físico con guía activa, cualquier anticipo de envío se reembolsa al 100%.",
    };
    db.codSettings = {
      ...current,
      ...input,
      preferredCodCarrier: "COORDINADORA",
    };
    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: "ADMIN",
      action: "COD_SETTINGS_UPDATED",
      entityType: "CodWorkflowSettings",
      entityId: "cod-settings",
      summary: `Configuración de Contra Entrega y controles de rechazo actualizada por ${input.actorEmail}.`,
    });
    return db.codSettings;
  });
}

/**
 * 13. AUTHENTIC CUSTOMER REVIEWS & POST-DELIVERY REVIEW COLLECTION ENGINE
 * - Associates each review with its product and business line.
 * - Shows "Compra verificada" ONLY when an actual qualifying order in db.orders supports it.
 * - Keeps both positive (4-5★) and negative/critical (1-3★) legitimate feedback eligible for publication.
 * - Supports administrator moderation and importing authentic reviews supplied by the business.
 */
export const VERIFIED_REVIEWS_BUSINESS_TARGET = 357;

/**
 * Authoritative 8-check backend verification of whether a customer or guest-invitation
 * token holder genuinely purchased the exact product in PostgreSQL (`db.orders`).
 */
export function verifyCustomerPurchaseEligibility(
  db: CommerceDatabaseState,
  input: {
    productIdOrHandle: string;
    customerEmail?: string;
    orderNumber?: string;
    invitationToken?: string;
  },
):
  | {
      eligible: true;
      order: Order;
      orderItem: OrderItem;
      product: EnterpriseProduct;
      tokenJti: string | null;
      message: string;
    }
  | {
      eligible: false;
      error: string;
      reason: string;
    } {
  const unauthorizedMessage =
    "Solo los clientes que hayan comprado este producto en Samba Pet pueden dejar una reseña.";

  const product = db.products.find(
    (p) => p.id === input.productIdOrHandle || p.handle === input.productIdOrHandle,
  );
  if (!product) {
    return {
      eligible: false,
      error: unauthorizedMessage,
      reason: "Producto no encontrado en el catálogo oficial.",
    };
  }

  let resolvedEmail = (input.customerEmail ?? "").trim().toLowerCase();
  let resolvedOrderNumber =
    (input.orderNumber ?? "").trim().replace(/^#/, "").toUpperCase();
  let resolvedOrderId: string | null = null;
  let tokenJti: string | null = null;

  if (input.invitationToken && input.invitationToken.trim()) {
    const tokCheck = verifyGuestReviewInvitationToken(
      input.invitationToken.trim(),
      db.usedReviewInvitationTokens ?? [],
    );
    if (!tokCheck.valid) {
      return {
        eligible: false,
        error: tokCheck.reason,
        reason: tokCheck.reason,
      };
    }
    if (
      tokCheck.payload.productId !== product.id &&
      tokCheck.payload.productHandle !== product.handle
    ) {
      return {
        eligible: false,
        error: unauthorizedMessage,
        reason: "El token de invitación corresponde a un producto distinto.",
      };
    }
    resolvedOrderId = tokCheck.payload.orderId;
    resolvedOrderNumber = tokCheck.payload.orderNumber;
    resolvedEmail = tokCheck.payload.customerEmail;
    tokenJti = tokCheck.payload.jti;
  }

  // 1 & 2. Locate order in PostgreSQL
  const candidateOrders = db.orders.filter((o) => {
    if (resolvedOrderId && o.id === resolvedOrderId) return true;
    if (resolvedOrderNumber && o.orderNumber.toUpperCase() === resolvedOrderNumber) {
      return true;
    }
    if (!resolvedOrderNumber && resolvedEmail && o.customerEmail.toLowerCase() === resolvedEmail) {
      return o.items.some((i) => i.productId === product.id);
    }
    return false;
  });

  if (candidateOrders.length === 0) {
    return {
      eligible: false,
      error: unauthorizedMessage,
      reason: "No existe ningún pedido registrado con esos datos.",
    };
  }

  // 3. Verify matching customer and order relationship (prevent reviewing another customer's order)
  const matchingOwnerOrders = candidateOrders.filter((o) => {
    if (!resolvedEmail) return false;
    return o.customerEmail.toLowerCase() === resolvedEmail;
  });

  if (matchingOwnerOrders.length === 0) {
    return {
      eligible: false,
      error: unauthorizedMessage,
      reason: "El correo electrónico no coincide con el comprador titular del pedido.",
    };
  }

  // 4 & 5. Verify matching product and order item
  const ordersWithProduct = matchingOwnerOrders.filter((o) =>
    o.items.some((i) => i.productId === product.id),
  );
  if (ordersWithProduct.length === 0) {
    return {
      eligible: false,
      error: unauthorizedMessage,
      reason: "El pedido indicado no incluye este producto.",
    };
  }

  // 6 & 7. Verify trusted confirmed payment status and fulfillment status
  const paidOrDeliveredOrders = ordersWithProduct.filter((o) => {
    if (
      o.status === "cancelled" ||
      o.paymentStatus === "failed" ||
      o.paymentStatus === "expired" ||
      o.paymentLifecycleStatus === "DECLINED" ||
      o.paymentLifecycleStatus === "EXPIRED"
    ) {
      return false;
    }
    const isFullCod =
      o.paymentProvider === "CASH_ON_DELIVERY" &&
      o.codControl?.codPaymentMode !== "COD_SHIPPING_PREPAID";
    if (isFullCod) {
      return (
        o.paymentStatus === "paid" ||
        o.fulfillmentLifecycleStatus === "DELIVERED" ||
        o.codControl?.codDeliveryStatus === "DELIVERED" ||
        o.codControl?.codDeliveryStatus === "COD_COLLECTION_CONFIRMED"
      );
    }
    return (
      o.paymentStatus === "paid" ||
      o.paymentStatus === "partially_paid" ||
      o.paymentStatus === "partially_refunded" ||
      o.paymentLifecycleStatus === "APPROVED" ||
      o.paymentLifecycleStatus === "PARTIALLY_PAID" ||
      o.paymentLifecycleStatus === "PARTIALLY_REFUNDED" ||
      o.fulfillmentLifecycleStatus === "DELIVERED"
    );
  });

  if (paidOrDeliveredOrders.length === 0) {
    return {
      eligible: false,
      error: unauthorizedMessage,
      reason:
        "El pago del pedido aún se encuentra pendiente o fue rechazado. Solo pedidos con pago confirmado o entregados califican para reseña verificada.",
    };
  }

  // 8. Enforce no duplicate review for the same eligible order + product
  const eligibleOrder = paidOrDeliveredOrders.find(
    (o) =>
      !(db.reviews ?? []).some(
        (r) =>
          !r.isTestData &&
          r.orderId === o.id &&
          r.productId === product.id &&
          r.status !== "REJECTED",
      ),
  );

  if (!eligibleOrder) {
    return {
      eligible: false,
      error: "Ya registraste una reseña verificada para este producto con tu pedido.",
      reason: "No se permiten reseñas duplicadas para el mismo artículo y pedido.",
    };
  }

  const matchedItem = eligibleOrder.items.find((i) => i.productId === product.id)!;

  return {
    eligible: true,
    order: eligibleOrder,
    orderItem: matchedItem,
    product,
    tokenJti,
    message: "Tu compra fue verificada. ¡Comparte tu experiencia!",
  };
}

export async function submitAuthenticCustomerReview(input: {
  productIdOrHandle: string;
  variantTitle?: string;
  rating: number;
  title: string;
  comment: string;
  customerDisplayName: string;
  customerEmail: string;
  city: string;
  orderNumber?: string;
  invitationToken?: string;
  requireVerifiedPurchase?: boolean;
  photoUrl?: string | null;
  photoCaption?: string | null;
  autoPublish?: boolean;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const cleanName = escapeHtmlText(input.customerDisplayName.trim());
    const cleanEmail = input.customerEmail.trim().toLowerCase();
    const cleanTitle = escapeHtmlText(input.title.trim());
    const cleanComment = escapeHtmlText(input.comment.trim());
    const rating = Math.min(5, Math.max(1, Math.round(input.rating)));
    const safePhotoUrl = validateSafeImageUrlOrDataUri(input.photoUrl);

    if (cleanName.length < 2 || (!cleanEmail.includes("@") && !input.invitationToken)) {
      throw new Error("Ingresa tu nombre y un correo electrónico válido.");
    }
    if (cleanTitle.length < 3 || cleanComment.length < 10) {
      throw new Error(
        "Ingresa un título y un comentario de al menos 10 caracteres sobre tu experiencia.",
      );
    }

    const product = db.products.find(
      (p) => p.id === input.productIdOrHandle || p.handle === input.productIdOrHandle,
    );
    if (!product) {
      throw new Error("Producto a reseñar no encontrado en el catálogo.");
    }

    const cleanOrdNum = input.orderNumber?.trim().replace(/^#/, "").toUpperCase() || "";
    const strictCheckRequired =
      input.requireVerifiedPurchase === true ||
      Boolean(input.invitationToken?.trim()) ||
      Boolean(cleanOrdNum);

    const elig = verifyCustomerPurchaseEligibility(db, {
      productIdOrHandle: product.id,
      customerEmail: cleanEmail,
      orderNumber: cleanOrdNum || undefined,
      invitationToken: input.invitationToken,
    });

    if (strictCheckRequired && !elig.eligible) {
      throw new Error(
        elig.reason && !elig.error.includes(elig.reason)
          ? `${elig.error} (${elig.reason})`
          : elig.error,
      );
    }

    if (elig.eligible && elig.tokenJti) {
      if (!Array.isArray(db.usedReviewInvitationTokens)) {
        db.usedReviewInvitationTokens = [];
      }
      db.usedReviewInvitationTokens.push(elig.tokenJti);
    }

    const qualifyingOrder = elig.eligible ? elig.order : undefined;
    const qualifyingItem = elig.eligible ? elig.orderItem : undefined;
    const finalEmail = qualifyingOrder
      ? qualifyingOrder.customerEmail.toLowerCase()
      : cleanEmail;

    const nowIso = new Date().toISOString();
    const review: CustomerReview = {
      id: `rev-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      productHandle: product.handle,
      productTitle: product.title,
      variantTitle:
        qualifyingItem?.variantTitle ||
        input.variantTitle?.trim() ||
        product.variants[0]?.title ||
        "Presentación Estándar",
      businessLine: product.businessLine ?? "WATER_FILTERS",
      category: product.category,
      rating,
      title: cleanTitle,
      comment: cleanComment,
      customerDisplayName: cleanName,
      customerEmail: finalEmail,
      city: escapeHtmlText(input.city.trim() || qualifyingOrder?.shippingAddress.city || "Colombia"),
      orderId: qualifyingOrder?.id ?? null,
      orderNumber: qualifyingOrder?.orderNumber ?? null,
      orderItemId: qualifyingItem?.id ?? null,
      verifiedPurchase: Boolean(qualifyingOrder),
      isTestData: false,
      status: input.autoPublish === false ? "PENDING_MODERATION" : "PUBLISHED",
      photoUrl: safePhotoUrl,
      photoCaption: input.photoCaption?.trim()
        ? escapeHtmlText(input.photoCaption.trim())
        : null,
      helpfulCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (!Array.isArray(db.reviews)) {
      db.reviews = [];
    }
    db.reviews.unshift(review);

    outbox.audit({
      actorEmail: finalEmail,
      actorRole: "SUPPORT",
      action: "CUSTOMER_REVIEW_SUBMITTED",
      entityType: "CustomerReview",
      entityId: review.id,
      summary: `Reseña (${rating}★) enviada para ${product.title} por ${cleanName} (${
        review.verifiedPurchase
          ? `✓ Compra verificada: ${qualifyingOrder?.orderNumber}`
          : "Sin orden verificada asociada"
      }).`,
    });

    return review;
  });
}

export async function moderateCustomerReview(input: {
  reviewId: string;
  action: ReviewModerationStatus | "DELETE";
  adminResponse?: string | null;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    if (!Array.isArray(db.reviews)) db.reviews = [];
    const idx = db.reviews.findIndex((r) => r.id === input.reviewId);
    if (idx === -1) throw new Error("Reseña no encontrada.");

    const target = db.reviews[idx]!;
    const nowIso = new Date().toISOString();
    if (input.action === "DELETE") {
      db.reviews.splice(idx, 1);
    } else {
      target.status = input.action;
      if (input.adminResponse !== undefined) {
        target.adminResponse = input.adminResponse?.trim()
          ? escapeHtmlText(input.adminResponse.trim())
          : null;
        target.adminRespondedAt = target.adminResponse ? nowIso : null;
      }
      target.updatedAt = nowIso;
    }

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "CUSTOMER_REVIEW_MODERATED",
      entityType: "CustomerReview",
      entityId: target.id,
      summary: `Reseña ${target.id} (${target.productTitle} · ${target.rating}★) moderada: ${input.action}.`,
    });

    return target;
  });
}

export async function importAuthenticCustomerReviews(input: {
  reviews: Array<{
    productIdOrHandle: string;
    variantTitle?: string;
    rating: number;
    title: string;
    comment: string;
    customerDisplayName: string;
    customerEmail?: string;
    city?: string;
    orderNumber?: string;
    photoUrl?: string | null;
    createdAt?: string;
  }>;
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    if (!Array.isArray(db.reviews)) db.reviews = [];
    const imported: CustomerReview[] = [];

    for (const item of input.reviews) {
      const product = db.products.find(
        (p) => p.id === item.productIdOrHandle || p.handle === item.productIdOrHandle,
      );
      if (!product) continue;

      const cleanOrdNum = item.orderNumber?.trim().replace(/^#/, "").toUpperCase() || "";
      const qualifyingOrder = cleanOrdNum
        ? db.orders.find(
            (o) =>
              o.orderNumber.toUpperCase() === cleanOrdNum &&
              (o.paymentStatus === "paid" ||
                o.paymentStatus === "partially_paid" ||
                o.fulfillmentLifecycleStatus === "DELIVERED") &&
              o.items.some((i) => i.productId === product.id),
          )
        : undefined;

      const nowIso = item.createdAt || new Date().toISOString();
      const safePhotoUrl = validateSafeImageUrlOrDataUri(item.photoUrl);
      const rev: CustomerReview = {
        id: `rev-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        productHandle: product.handle,
        productTitle: product.title,
        variantTitle: escapeHtmlText(
          item.variantTitle?.trim() || product.variants[0]?.title || "Presentación Estándar",
        ),
        businessLine: product.businessLine ?? "WATER_FILTERS",
        category: product.category,
        rating: Math.min(5, Math.max(1, Math.round(item.rating))),
        title: escapeHtmlText(item.title.trim()),
        comment: escapeHtmlText(item.comment.trim()),
        customerDisplayName: escapeHtmlText(item.customerDisplayName.trim()),
        customerEmail: item.customerEmail?.trim().toLowerCase() || "cliente@videcol.co",
        city: escapeHtmlText(item.city?.trim() || "Colombia"),
        orderId: qualifyingOrder?.id ?? null,
        orderNumber: qualifyingOrder?.orderNumber ?? (cleanOrdNum || null),
        verifiedPurchase: Boolean(qualifyingOrder),
        status: "PUBLISHED",
        photoUrl: safePhotoUrl,
        photoCaption: null,
        helpfulCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.reviews.unshift(rev);
      imported.push(rev);
    }

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "CUSTOMER_REVIEWS_IMPORTED",
      entityType: "CustomerReview",
      entityId: `batch-${imported.length}`,
      summary: `Importadas ${imported.length} reseñas auténticas al catálogo VIDECOL por ${input.actorEmail}.`,
    });

    return imported;
  });
}

export async function restoreHistoricalCustomerReviews(input: {
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    if (!Array.isArray(db.reviews)) db.reviews = [];
    let restoredCount = 0;
    for (const hist of RESTORED_PUBLISHED_REVIEWS) {
      const exists = db.reviews.some((r) => r.id === hist.id);
      if (!exists) {
        db.reviews.push({ ...hist });
        restoredCount += 1;
      }
    }
    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "HISTORICAL_REVIEWS_RESTORED",
      entityType: "CustomerReview",
      entityId: `restored-${restoredCount}`,
      summary: `Restauradas ${restoredCount} reseñas históricas publicadas en el catálogo VIDECOL por ${input.actorEmail}.`,
    });
    return { restoredCount, totalReviews: db.reviews.length };
  });
}

export function getPublishedReviewsAndSummary(
  db: CommerceDatabaseState,
  filters?: {
    productId?: string;
    productHandle?: string;
    businessLine?: "ALL" | BusinessLine;
    category?: string;
    verifiedOnly?: boolean;
  },
) {
  // Resolve stable product record by ID or handle so renames/slug changes never desynchronize header vs review list
  const targetProduct =
    (filters?.productId ||
      (filters?.productHandle &&
        filters.productHandle !== "all" &&
        filters.productHandle !== "ALL"))
      ? (db.products ?? []).find(
          (p) =>
            (filters?.productId && p.id === filters.productId) ||
            (filters?.productHandle && p.handle === filters.productHandle),
        ) ?? null
      : null;

  // Never include synthetic test data (`isTestData === true`) in production review summaries
  const allPublished = (db.reviews ?? []).filter((r) => {
    if (r.isTestData || r.status !== "PUBLISHED") return false;
    // Prevent variant/presentation mismatch when a product was repurposed (e.g. Bolsas para mascotas 23x30cm vs 30x40cm household roll x100)
    const ownerProd = (db.products ?? []).find(
      (p) => p.id === r.productId || p.handle === r.productHandle,
    );
    if (ownerProd) {
      const prodText = `${ownerProd.title} ${ownerProd.variants.map((v) => v.title).join(" ")}`.toLowerCase();
      const revText = `${r.variantTitle ?? ""} ${r.title ?? ""} ${r.comment ?? ""}`.toLowerCase();
      const isPetBagProduct =
        prodText.includes("mascota") || prodText.includes("23x30") || prodText.includes("23 × 30");
      const isHousehold30x40Review =
        revText.includes("30x40") ||
        revText.includes("30 × 40") ||
        revText.includes("mercado") ||
        revText.includes("orgánicos");
      if (isPetBagProduct && isHousehold30x40Review && !r.orderId) {
        return false;
      }
    }
    return true;
  });

  const filtered = allPublished.filter((r) => {
    if (filters?.verifiedOnly && !r.verifiedPurchase) {
      return false;
    }
    if (
      (filters?.productId && filters.productId !== "all" && filters.productId !== "ALL") ||
      (filters?.productHandle &&
        filters.productHandle !== "all" &&
        filters.productHandle !== "ALL")
    ) {
      const matchesTarget = targetProduct
        ? r.productId === targetProduct.id || r.productHandle === targetProduct.handle
        : (filters?.productId && r.productId === filters.productId) ||
          (filters?.productHandle && r.productHandle === filters.productHandle);
      if (!matchesTarget) {
        return false;
      }
    }
    if (
      filters?.businessLine &&
      filters.businessLine !== "ALL" &&
      r.businessLine !== filters.businessLine
    ) {
      return false;
    }
    if (filters?.category && filters.category !== "ALL" && r.category !== filters.category) {
      return false;
    }
    return true;
  });

  const totalCount = filtered.length;
  const rawAvg =
    totalCount > 0
      ? filtered.reduce((s, r) => s + r.rating, 0) / totalCount
      : 0;
  const averageRating = totalCount > 0 ? Number(rawAvg.toFixed(1)) : 0;
  const verifiedList = filtered.filter((r) => r.verifiedPurchase);
  const verifiedCount = verifiedList.length;
  const verifiedAverageRating =
    verifiedCount > 0
      ? Number((verifiedList.reduce((s, r) => s + r.rating, 0) / verifiedCount).toFixed(1))
      : 0;

  const starDistribution = [5, 4, 3, 2, 1].map((stars) => {
    const count = filtered.filter((r) => r.rating === stars).length;
    const pct = totalCount > 0 ? Number(((count / totalCount) * 100).toFixed(1)) : 0;
    return { stars, count, pct };
  });

  const allVerifiedInStore = allPublished.filter((r) => r.verifiedPurchase).length;
  const invitationsSent = db.reviewInvitationsSentCount ?? 0;
  const conversionRatePercent =
    invitationsSent > 0
      ? Math.min(100, Number(((allVerifiedInStore / invitationsSent) * 100).toFixed(1)))
      : 0;

  return {
    reviews: filtered,
    totalCount,
    averageRating,
    verifiedCount,
    verifiedAverageRating,
    starDistribution,
    campaignTarget: {
      targetVerifiedReviews: VERIFIED_REVIEWS_BUSINESS_TARGET,
      currentVerifiedReviews: allVerifiedInStore,
      remainingToTarget: Math.max(0, VERIFIED_REVIEWS_BUSINESS_TARGET - allVerifiedInStore),
      progressPercent: Math.min(
        100,
        Number(((allVerifiedInStore / VERIFIED_REVIEWS_BUSINESS_TARGET) * 100).toFixed(1)),
      ),
      invitationsSentCount: invitationsSent,
      conversionRatePercent,
    },
  };
}

/**
 * Automated Post-Purchase Review Acquisition Campaign Engine (Section 8 & 12):
 * Scans paid/delivered orders in PostgreSQL (`db.orders`), generates short-lived,
 * single-use guest review invitation tokens (`signGuestReviewInvitationToken`) for
 * purchased items that have not yet been reviewed, and dispatches invitations to help
 * VIDECOL genuinely reach its target of 357 verified customer reviews.
 */
export async function evaluateAndSendPostPurchaseReviewInvitations(options?: {
  siteBaseUrl?: string;
  actorEmail?: string;
}): Promise<{
  invitationsDispatched: number;
  totalInvitationsSent: number;
  verifiedReviewsCount: number;
  targetVerifiedReviews: number;
  progressPercent: number;
  invitations: Array<{
    orderNumber: string;
    customerEmail: string;
    productHandle: string;
    productTitle: string;
    invitationToken: string;
    reviewUrl: string;
  }>;
}> {
  const baseUrl = (
    options?.siteBaseUrl ??
    process.env.NEXT_PUBLIC_SITE_URL ??
    "https://empresa-millonaria.vercel.app"
  ).replace(/\/$/, "");

  return commerceDb.withTransaction((db, outbox) => {
    const dispatched: Array<{
      orderNumber: string;
      customerEmail: string;
      productHandle: string;
      productTitle: string;
      invitationToken: string;
      reviewUrl: string;
    }> = [];

    for (const ord of db.orders) {
      const isQualifying =
        ord.status !== "cancelled" &&
        (ord.paymentStatus === "paid" ||
          ord.paymentLifecycleStatus === "APPROVED" ||
          ord.fulfillmentLifecycleStatus === "DELIVERED" ||
          ord.codControl?.codDeliveryStatus === "DELIVERED" ||
          ord.codControl?.codDeliveryStatus === "COD_COLLECTION_CONFIRMED");
      if (!isQualifying) continue;

      for (const item of ord.items) {
        const prod = db.products.find((p) => p.id === item.productId);
        if (!prod) continue;

        const alreadyReviewed = (db.reviews ?? []).some(
          (r) => !r.isTestData && r.orderId === ord.id && r.productId === prod.id,
        );
        if (alreadyReviewed) continue;

        const notifIdempotencyKey = `post-purchase-review-invite:${ord.id}:${prod.id}`;
        const alreadyInvited = db.notifications.some(
          (n) => n.idempotencyKey === notifIdempotencyKey,
        );
        if (alreadyInvited) continue;

        const token = signGuestReviewInvitationToken({
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          customerEmail: ord.customerEmail,
          productId: prod.id,
          productHandle: prod.handle,
        });
        const reviewUrl = `${baseUrl}/products/${encodeURIComponent(prod.handle)}?orden=${encodeURIComponent(ord.orderNumber)}&inv=${encodeURIComponent(token)}#reviews`;

        outbox.notify({
          idempotencyKey: notifIdempotencyKey,
          channel: "EMAIL",
          recipient: ord.customerEmail,
          eventTrigger: "shipment.delivered",
          title: `¿Qué tal tu ${prod.title}? · Comparte tu reseña verificada en VIDECOL`,
          body: `Hola ${ord.customerName.split(" ")[0] ?? "Cliente"}, tu compra (${ord.orderNumber}) fue verificada. Deja tu opinión con insignia ✓ Compra verificada en un clic: ${reviewUrl}`,
        });

        db.reviewInvitationsSentCount = (db.reviewInvitationsSentCount ?? 0) + 1;
        dispatched.push({
          orderNumber: ord.orderNumber,
          customerEmail: ord.customerEmail,
          productHandle: prod.handle,
          productTitle: prod.title,
          invitationToken: token,
          reviewUrl,
        });
      }
    }

    if (dispatched.length > 0) {
      outbox.audit({
        actorEmail: options?.actorEmail ?? "automation@videcol.co",
        actorRole: "ADMIN",
        action: "REVIEW_INVITATIONS_DISPATCHED",
        entityType: "CustomerReviewCampaign",
        entityId: `batch-${dispatched.length}`,
        summary: `Enviadas ${dispatched.length} invitaciones post-compra con token de un solo uso hacia la meta de ${VERIFIED_REVIEWS_BUSINESS_TARGET} reseñas verificadas.`,
      });
    }

    const verifiedCount = (db.reviews ?? []).filter(
      (r) => !r.isTestData && r.status === "PUBLISHED" && r.verifiedPurchase,
    ).length;
    const totalSent = db.reviewInvitationsSentCount ?? 0;

    return {
      invitationsDispatched: dispatched.length,
      totalInvitationsSent: totalSent,
      verifiedReviewsCount: verifiedCount,
      targetVerifiedReviews: VERIFIED_REVIEWS_BUSINESS_TARGET,
      progressPercent: Math.min(
        100,
        Number(((verifiedCount / VERIFIED_REVIEWS_BUSINESS_TARGET) * 100).toFixed(1)),
      ),
      invitations: dispatched,
    };
  });
}

/**
 * Evaluates and dispatches customer-chosen Cartridge Aragon (Ref. 30050) replenishment reminders
 * (90, 180, or 365 days after purchase/delivery).
 * - Trigger: `order.cartridgeReplenishmentReminderDays` is set and `nowMs >= Date.parse(order.cartridgeReplenishmentScheduledFor)`.
 * - Send condition: Order is paid (`paymentStatus === "paid"`) and not cancelled/refunded, and customer is not unsubscribed.
 * - Cancellation condition: If the customer already placed a newer paid order for a replacement cartridge (`CAR-001-UNI` / `CAR-002-PACK3`),
 *   cancels the pending reminder without sending spam.
 */
export async function evaluateAndSendCartridgeReplenishmentReminders(options?: {
  nowMs?: number;
  actorEmail?: string;
}) {
  const nowMs = options?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  return commerceDb.withTransaction((db, outbox) => {
    const dispatched: Array<{
      orderId: string;
      orderNumber: string;
      customerEmail: string;
      reminderDays: number;
    }> = [];
    const cancelledByRecentPurchase: string[] = [];

    for (const ord of db.orders) {
      if (
        !ord.cartridgeReplenishmentReminderDays ||
        !ord.cartridgeReplenishmentScheduledFor ||
        ord.cartridgeReplenishmentSentAt
      ) {
        continue;
      }
      if (ord.status === "cancelled" || ord.paymentStatus !== "paid") {
        continue;
      }
      const scheduledMs = Date.parse(ord.cartridgeReplenishmentScheduledFor);
      if (Number.isNaN(scheduledMs) || nowMs < scheduledMs) {
        continue;
      }
      const emailLower = ord.customerEmail.trim().toLowerCase();
      if ((db.unsubscribedEmails ?? []).includes(emailLower)) {
        continue;
      }

      // Check if customer already bought a replacement cartridge after this order was created
      const orderCreatedMs = Date.parse(ord.createdAt);
      const alreadyReorderedCartridge = db.orders.some(
        (newer) =>
          newer.id !== ord.id &&
          newer.customerEmail.trim().toLowerCase() === emailLower &&
          newer.paymentStatus === "paid" &&
          Date.parse(newer.createdAt) > orderCreatedMs &&
          newer.items.some(
            (it) =>
              it.sku === "CAR-001-UNI" ||
              it.sku === "CAR-002-PACK3" ||
              it.sku === "KIT-001-FAM",
          ),
      );
      if (alreadyReorderedCartridge) {
        ord.cartridgeReplenishmentSentAt = `CANCELLED_BY_REORDER:${nowIso}`;
        cancelledByRecentPurchase.push(ord.orderNumber);
        continue;
      }

      ord.cartridgeReplenishmentSentAt = nowIso;
      dispatched.push({
        orderId: ord.id,
        orderNumber: ord.orderNumber,
        customerEmail: ord.customerEmail,
        reminderDays: ord.cartridgeReplenishmentReminderDays,
      });

      outbox.notify({
        idempotencyKey: `cartridge-replenish-${ord.id}-${ord.cartridgeReplenishmentReminderDays}d`,
        channel: "EMAIL",
        recipient: ord.customerEmail,
        eventTrigger: "shipment.delivered",
        title: `¿Ya pasaron ${ord.cartridgeReplenishmentReminderDays} días con tu Geyser Euro? Es momento de revisar tu cartucho Aragon 30050`,
        body: `Hola ${ord.customerName}, programaste un recordatorio a los ${ord.cartridgeReplenishmentReminderDays} días de tu pedido ${ord.orderNumber}. Conserva tu filtro Geyser Euro 61005 y reemplaza solo el cartucho Aragon Ref. 30050 en https://www.videcol.com/products/cartucho-aragon-multietapa`,
      });
    }

    if (dispatched.length > 0 || cancelledByRecentPurchase.length > 0) {
      outbox.audit({
        actorEmail: options?.actorEmail ?? "automation@videcol.co",
        actorRole: "ADMIN",
        action: "CARTRIDGE_REPLENISHMENT_REMINDERS_PROCESSED",
        entityType: "CartridgeReplenishmentAutomation",
        entityId: `batch-${dispatched.length}`,
        summary: `Recordatorios de reposición de cartucho Aragon (Ref. 30050): ${dispatched.length} enviados, ${cancelledByRecentPurchase.length} cancelados por recompra previa.`,
      });
    }

    return {
      dispatchedCount: dispatched.length,
      cancelledByRecentPurchaseCount: cancelledByRecentPurchase.length,
      dispatched,
      cancelledByRecentPurchase,
    };
  });
}

/**
 * 14. STAFF & ADMINISTRATOR ACCOUNT MANAGEMENT (RBAC CRUD, ADMIN_PRO PARITY & CANONICAL OWNER PROTECTION)
 * - Super Admin OWNER (admin@sambapet.co, gerencia@sambapet.co, operaciones@sambapet.co) and Admin Pro (finanzas@sambapet.co) can manage staff.
 * - Corporate OWNER accounts are strictly protected on the server: no third party or Admin Pro can revoke,
 *   suspend, delete, downgrade, or alter an OWNER account's credentials/2FA, nor create an unauthorized OWNER.
 */
export async function upsertStaffAccount(input: {
  id?: string;
  email: string;
  name: string;
  role: UserRole;
  customRoleId?: string | null;
  assignedWarehouseId?: string | null;
  password?: string;
  securityPin?: string;
  totpSecret?: string;
  totpConfirmed?: boolean;
  active?: boolean;
  actorUserId?: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  if (!isExecutiveAdminRole(input.actorRole)) {
    throw new Error(
      "Acceso denegado: Solo el SUPER_ADMIN / OWNER o Admin Pro (ADMIN_PRO) pueden crear o modificar cuentas de personal.",
    );
  }

  return commerceDb.withTransaction((db, outbox) => {
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanName = escapeHtmlText(input.name.trim());
    if (!cleanEmail.includes("@") || cleanName.length < 2) {
      throw new Error("Ingresa un nombre y correo corporativo válidos para la cuenta de personal.");
    }

    if (!Array.isArray(db.staffAccounts)) {
      db.staffAccounts = [];
    }

    const nowIso = new Date().toISOString();
    const existing =
      (input.id ? db.staffAccounts.find((s) => s.id === input.id) : undefined) ??
      db.staffAccounts.find((s) => s.email.toLowerCase() === cleanEmail) ??
      (cleanEmail === CANONICAL_OWNER_EMAIL
        ? db.staffAccounts.find((s) => s.id === CANONICAL_OWNER_ID)
        : undefined);

    const isActorCanonicalOwner =
      isOwnerRole(input.actorRole) &&
      (!input.actorUserId || isCanonicalOwnerId(input.actorUserId)) &&
      isCanonicalOwnerEmailOrAlias(input.actorEmail);

    const isTargetCanonicalOwner = Boolean(
      (existing &&
        (isCanonicalOwnerId(existing.id) ||
          isCanonicalOwnerEmailOrAlias(existing.email) ||
          isOwnerRole(existing.role))) ||
        isCanonicalOwnerId(input.id) ||
        isCanonicalOwnerEmailOrAlias(cleanEmail),
    );

    // 1. Protect canonical OWNER accounts: never allow creating an unauthorized OWNER outside the 3 designated Samba Pet owners
    if (isOwnerRole(input.role)) {
      if (
        !existing ||
        (!isCanonicalOwnerId(existing.id) && !isCanonicalOwnerEmailOrAlias(cleanEmail))
      ) {
        throw new Error(
          `Restricción de propietario: Solo las cuentas propietarias autorizadas de Samba Pet (${CANONICAL_OWNER_ID} · ${CANONICAL_OWNER_EMAIL}, gerencia@sambapet.co, operaciones@sambapet.co) pueden tener rol OWNER.`,
        );
      }
    }

    // 2. Strict server-side protection of OWNER accounts & alias emails against third parties (including ADMIN_PRO)
    if (isTargetCanonicalOwner) {
      if (!isActorCanonicalOwner) {
        throw new Error(
          "Protección de cuenta OWNER: Ningún tercero ni Admin Pro puede modificar, degradar, suspender, cambiar correo, contraseña o segundo factor de una cuenta propietaria (OWNER) ni registrar sus alias reservados.",
        );
      }
      if (!isOwnerRole(input.role) || input.active === false) {
        throw new Error(
          "Protección de cuenta OWNER: No se puede degradar ni suspender a un propietario (OWNER) mediante gestión ordinaria de personal.",
        );
      }
    }

    if (existing) {
      let credentialsRotated = false;
      existing.name = cleanName;
      existing.email =
        existing.id === CANONICAL_OWNER_ID ? CANONICAL_OWNER_EMAIL : cleanEmail;
      existing.role = input.role;
      if (input.customRoleId !== undefined) {
        existing.customRoleId = input.customRoleId || null;
      }
      existing.assignedWarehouseId =
        input.assignedWarehouseId !== undefined
          ? input.assignedWarehouseId
          : existing.assignedWarehouseId;
      if (input.password && input.password.trim().length >= 6) {
        existing.password = hashPasswordScrypt(input.password.trim());
        credentialsRotated = true;
      }
      if (input.securityPin && input.securityPin.trim().length >= 4) {
        existing.securityPin = input.securityPin.trim();
        credentialsRotated = true;
      }
      if (input.totpSecret !== undefined) {
        existing.totpSecret = input.totpSecret.trim()
          ? encryptTotpSecretAtRest(input.totpSecret.trim())
          : undefined;
        if (existing.totpSecret) {
          existing.totpConfirmed = input.totpConfirmed ?? true;
        }
        credentialsRotated = true;
      }
      if (input.totpConfirmed !== undefined) {
        existing.totpConfirmed = input.totpConfirmed;
      }
      if (input.active !== undefined) {
        existing.active = input.active;
      }
      existing.sessionVersion = (existing.sessionVersion ?? 1) + 1;
      if (credentialsRotated) {
        existing.credentialVersion = (existing.credentialVersion ?? 1) + 1;
      }
      existing.updatedAt = nowIso;

      outbox.audit({
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        action: "STAFF_ACCOUNT_UPDATED",
        entityType: "StaffAccount",
        entityId: existing.id,
        summary: `Cuenta de personal ${existing.email} actualizada por ${input.actorEmail} (Rol: ${existing.role}, Puesto: ${existing.customRoleId ?? "Base"}, Activa: ${existing.active}).`,
      });
      return existing;
    }

    const created: StaffAccount = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email: cleanEmail,
      name: cleanName,
      role: input.role,
      customRoleId: input.customRoleId ?? null,
      assignedWarehouseId: input.assignedWarehouseId ?? null,
      active: input.active ?? true,
      sessionVersion: 1,
      credentialVersion: 1,
      ...(input.password && input.password.trim().length >= 6
        ? { password: hashPasswordScrypt(input.password.trim()) }
        : {}),
      ...(input.securityPin && input.securityPin.trim().length >= 4
        ? { securityPin: input.securityPin.trim() }
        : {}),
      ...(input.totpSecret && input.totpSecret.trim().length >= 8
        ? {
            totpSecret: encryptTotpSecretAtRest(input.totpSecret.trim()),
            totpConfirmed: input.totpConfirmed ?? true,
          }
        : { totpConfirmed: false }),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.staffAccounts.push(created);

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "STAFF_ACCOUNT_CREATED",
      entityType: "StaffAccount",
      entityId: created.id,
      summary: `Nueva cuenta de personal creada para ${created.email} con rol ${created.role} (${created.customRoleId ?? "Estándar"}) por ${input.actorEmail}.`,
    });

    return created;
  });
}

export async function toggleStaffAccountActive(input: {
  staffId: string;
  active: boolean;
  actorUserId?: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  if (!isExecutiveAdminRole(input.actorRole)) {
    throw new Error(
      "Acceso denegado: Solo Super Admin (OWNER) o Admin Pro (ADMIN_PRO) pueden activar o desactivar cuentas de personal.",
    );
  }

  return commerceDb.withTransaction((db, outbox) => {
    if (!Array.isArray(db.staffAccounts)) db.staffAccounts = [];
    const target = db.staffAccounts.find((s) => s.id === input.staffId);
    if (!target) throw new Error("Cuenta de personal no encontrada.");
    if (
      target.id === CANONICAL_OWNER_ID ||
      target.email.toLowerCase() === CANONICAL_OWNER_EMAIL ||
      isOwnerRole(target.role)
    ) {
      throw new Error(
        "Protección de cuenta OWNER: No se puede desactivar ni suspender la cuenta maestra principal de Santi (OWNER / SUPER_ADMIN).",
      );
    }

    target.active = input.active;
    target.sessionVersion = (target.sessionVersion ?? 1) + 1;
    target.updatedAt = new Date().toISOString();
    if (!input.active) {
      void revokeAdminPushSubscriptionsForStaffInTx(
        db,
        target.id,
        `Cuenta suspendida por ${input.actorEmail}.`,
      );
    }

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: input.active ? "STAFF_ACCOUNT_ACTIVATED" : "STAFF_ACCOUNT_DEACTIVATED",
      entityType: "StaffAccount",
      entityId: target.id,
      summary: `Cuenta de personal ${target.email} (${target.role}) ${
        input.active ? "activada" : "desactivada"
      } por ${input.actorEmail}.`,
    });

    return target;
  });
}

export async function deleteStaffAccount(input: {
  staffId: string;
  actorUserId?: string;
  actorEmail: string;
  actorRole: UserRole;
}) {
  if (!isExecutiveAdminRole(input.actorRole)) {
    throw new Error(
      "Acceso denegado: Solo Super Admin (OWNER) o Admin Pro (ADMIN_PRO) pueden eliminar cuentas de personal.",
    );
  }

  return commerceDb.withTransaction((db, outbox) => {
    if (!Array.isArray(db.staffAccounts)) db.staffAccounts = [];
    const idx = db.staffAccounts.findIndex((s) => s.id === input.staffId);
    if (idx === -1) throw new Error("Cuenta de personal no encontrada.");
    const target = db.staffAccounts[idx]!;
    if (
      target.id === CANONICAL_OWNER_ID ||
      target.email.toLowerCase() === CANONICAL_OWNER_EMAIL ||
      isOwnerRole(target.role)
    ) {
      throw new Error(
        "Protección de cuenta OWNER: No se puede eliminar la cuenta maestra principal del propietario (Santi).",
      );
    }

    void revokeAdminPushSubscriptionsForStaffInTx(
      db,
      target.id,
      `Cuenta eliminada por ${input.actorEmail}.`,
    );
    db.staffAccounts.splice(idx, 1);

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "STAFF_ACCOUNT_DELETED",
      entityType: "StaffAccount",
      entityId: target.id,
      summary: `Cuenta de personal ${target.email} (${target.role}) eliminada permanentemente por ${input.actorEmail}.`,
    });

    return { deletedId: target.id, email: target.email };
  });
}

/**
 * 15. MANDATORY TOTP 2FA ENROLLMENT & SINGLE-USE RECOVERY CODES
 */
export type StaffTotpEnrollmentResult =
  | {
      mode: "RESET";
      staffId: string;
      email: string;
      totpConfirmed: boolean;
    }
  | {
      mode: "PREPARE";
      staffId: string;
      email: string;
      secret: string;
      otpauthUri: string;
      currentCodePreview: string;
      totpConfirmed: boolean;
    }
  | {
      mode: "CONFIRM";
      staffId: string;
      email: string;
      totpConfirmed: boolean;
      recoveryCodesPlainOneTime: string[];
    };

export async function prepareOrConfirmStaffTotpEnrollment(input: {
  staffId?: string;
  email: string;
  mode: "PREPARE" | "CONFIRM" | "RESET";
  providedTotpCode?: string;
  proposedSecret?: string;
  allowRotationByAuthenticatedSession?: boolean;
  actorUserId: string;
  actorEmail: string;
  actorRole: UserRole;
}): Promise<StaffTotpEnrollmentResult> {
  return commerceDb.withTransaction<StaffTotpEnrollmentResult>((db, outbox) => {
    if (!Array.isArray(db.staffAccounts)) db.staffAccounts = [];
    const cleanEmail = input.email.trim().toLowerCase();
    const target =
      (input.staffId ? db.staffAccounts.find((s) => s.id === input.staffId) : undefined) ??
      db.staffAccounts.find((s) => s.email.toLowerCase() === cleanEmail) ??
      (cleanEmail === CANONICAL_OWNER_EMAIL
        ? db.staffAccounts.find((s) => s.id === CANONICAL_OWNER_ID)
        : undefined);
    if (!target) {
      throw new Error("Cuenta administrativa no encontrada para configurar TOTP.");
    }

    // Protect OWNER TOTP from being reset by any non-OWNER user
    const isTargetOwner =
      isCanonicalOwnerId(target.id) ||
      isCanonicalOwnerEmailOrAlias(target.email) ||
      isCanonicalOwnerEmailOrAlias(cleanEmail) ||
      isOwnerRole(target.role);
    if (
      isTargetOwner &&
      !isCanonicalOwnerId(input.actorUserId) &&
      input.actorUserId !== target.id
    ) {
      throw new Error(
        "Protección de cuenta OWNER: Solo el propietario titular puede configurar o rotar su propio segundo factor TOTP y códigos de recuperación.",
      );
    }

    // Zero-Trust: Only allow enrollment, rotation, or reset from an authenticated /admin session
    if (!input.allowRotationByAuthenticatedSession) {
      throw new Error(
        "Operación bloqueada por política Zero-Trust: La vinculación, rotación o reinicio de Authenticator solo puede ejecutarse dentro del panel /admin con sesión autenticada.",
      );
    }

    if (input.mode === "RESET") {
      target.totpSecret = undefined;
      target.totpAuthenticatorEnrolled = false;
      target.totpConfirmed = false;
      target.pendingTotpSecret = undefined;
      target.pendingTotpExpiresAt = null;
      target.pendingTotpChallengeId = null;
      target.totpEnrollmentOrigin = undefined;
      target.recoveryCodeHashes = undefined;
      target.recoveryReenrollRequired = false;
      target.lastUsedTotpStep = undefined;
      target.sessionVersion = (target.sessionVersion ?? 1) + 1;
      target.credentialVersion = (target.credentialVersion ?? 1) + 1;
      target.updatedAt = new Date().toISOString();

      outbox.audit({
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        action: "STAFF_TOTP_2FA_RESET",
        entityType: "StaffAccount",
        entityId: target.id,
        summary: `Autenticador TOTP reiniciado por sesión autenticada para ${target.email}. Sesiones previas revocadas.`,
      });

      return {
        mode: "RESET" as const,
        staffId: target.id,
        email: target.email,
        totpConfirmed: false,
      };
    }

    // Entrega 1.3 #1: PREPARE stores ONLY `pendingTotpSecret` with 10-minute TTL bound to user & store.
    // Opening, closing, or reloading the QR NEVER alters the currently active `totpSecret` or `totpAuthenticatorEnrolled`!
    if (input.mode === "PREPARE") {
      const secret = generateMfaTotpSecret(20);
      const challengeId = `totp-chal-${target.id}-${crypto.randomUUID().slice(0, 10)}`;
      target.pendingTotpSecret = encryptTotpSecretAtRest(secret);
      target.pendingTotpExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      target.pendingTotpChallengeId = challengeId;
      const otpauthUri = `otpauth://totp/Samba%20Pet:${encodeURIComponent(
        target.email,
      )}?secret=${secret}&issuer=Samba%20Pet&algorithm=SHA1&digits=6&period=30`;
      const currentCodePreview = generateTotpCode(secret, Date.now());
      return {
        mode: "PREPARE" as const,
        staffId: target.id,
        email: target.email,
        secret,
        otpauthUri,
        currentCodePreview,
        totpConfirmed: Boolean(target.totpAuthenticatorEnrolled ?? target.totpConfirmed),
      };
    }

    if (
      target.pendingTotpExpiresAt &&
      Date.parse(target.pendingTotpExpiresAt) <= Date.now()
    ) {
      target.pendingTotpSecret = undefined;
      target.pendingTotpExpiresAt = null;
      target.pendingTotpChallengeId = null;
      throw new Error(
        "El código QR pendiente caducó tras 10 minutos. Genera un nuevo código QR para vincular Microsoft Authenticator.",
      );
    }

    const pendingPlain = decryptTotpSecretAtRest(target.pendingTotpSecret);
    const clientProposedPlain = decryptTotpSecretAtRest(input.proposedSecret);
    const secretToVerify = pendingPlain || clientProposedPlain;
    if (!secretToVerify) {
      throw new Error("Genera primero el código QR pendiente antes de confirmar.");
    }
    const activePlain = decryptTotpSecretAtRest(target.totpSecret);
    const prevStepForSameSecret =
      activePlain && activePlain === secretToVerify ? target.lastUsedTotpStep : undefined;
    const totpCheck = verifyTotpCodeWithReplayProtection(
      secretToVerify,
      input.providedTotpCode ?? "",
      prevStepForSameSecret,
      Date.now(),
    );
    if (!totpCheck.valid) {
      throw new Error(
        totpCheck.replayed
          ? "Este código temporal de 6 dígitos ya fue utilizado. Espera los siguientes 30 segundos en Microsoft Authenticator."
          : "El código TOTP de 6 dígitos no coincide o expiró. El factor anterior permanece intacto.",
      );
    }

    const wasReplacingExistingFactor = Boolean(
      (target.totpAuthenticatorEnrolled ?? target.totpConfirmed) && target.totpSecret,
    );
    const { plainCodes, hashedCodes } = generateMfaRecoveryCodes(8);
    target.totpSecret = encryptTotpSecretAtRest(secretToVerify);
    target.totpAuthenticatorEnrolled = true;
    target.totpConfirmed = true;
    target.pendingTotpSecret = undefined;
    target.pendingTotpExpiresAt = null;
    target.pendingTotpChallengeId = null;
    target.recoveryReenrollRequired = false;
    target.totpDecryptionIncidentAt = null;
    target.totpEnrollmentOrigin = "AUTHENTICATED_SAMBA_ADMIN";
    target.lastUsedTotpStep = totpCheck.matchedStep;
    target.lastReauthenticatedAt = new Date().toISOString();
    target.recoveryCodeHashes = hashedCodes;
    target.sessionVersion = (target.sessionVersion ?? 1) + 1;
    target.credentialVersion = (target.credentialVersion ?? 1) + 1;
    target.updatedAt = new Date().toISOString();

    outbox.notify({
      idempotencyKey: `mfa-enrolled-${target.id}-${target.credentialVersion}`,
      channel: "IN_APP",
      recipient: target.email,
      eventTrigger: "inventory.updated",
      title: wasReplacingExistingFactor
        ? "Microsoft Authenticator actualizado en Samba Pet"
        : "Microsoft Authenticator vinculado en Samba Pet",
      body: `Tu segundo factor TOTP fue ${wasReplacingExistingFactor ? "rotado" : "activado"} y las sesiones anteriores fueron revocadas.`,
    });

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: wasReplacingExistingFactor ? "STAFF_TOTP_2FA_ROTATED" : "STAFF_TOTP_2FA_ENROLLED",
      entityType: "StaffAccount",
      entityId: target.id,
      summary: `Autenticador Microsoft Authenticator confirmado en Samba Pet y 8 códigos personales SPET-XXXXX-XXXXX generados para ${target.email} (sesiones previas revocadas).`,
    });

    return {
      mode: "CONFIRM" as const,
      staffId: target.id,
      email: target.email,
      totpConfirmed: true,
      recoveryCodesPlainOneTime: plainCodes,
    };
  });
}

/**
 * 16. DYNAMIC ROLE, PERMISSION, SENSITIVE FIELD & WAREHOUSE SCOPE EDITOR
 * Restricted to Super Admin (OWNER · Santi) and Admin Pro (ADMIN_PRO · Cristian & Jennifer).
 */
export async function upsertCustomRoleDefinition(input: {
  id?: string;
  name: string;
  description: string;
  baseRole?: UserRole;
  modulePermissions: Partial<Record<AdminModuleId, RoleActionPermission[]>>;
  sensitiveFields: SensitiveFieldPermission[];
  allowedWarehouseIds: string[];
  actorEmail: string;
  actorRole: UserRole;
}) {
  if (!isExecutiveAdminRole(input.actorRole)) {
    throw new Error(
      "Acceso denegado: Solo Super Admin (OWNER) o Admin Pro (ADMIN_PRO) pueden crear o editar roles y permisos.",
    );
  }

  return commerceDb.withTransaction((db, outbox) => {
    const cleanName = escapeHtmlText(input.name.trim());
    const cleanDesc = escapeHtmlText(input.description.trim());
    if (cleanName.length < 3) {
      throw new Error("El nombre del rol debe tener al menos 3 caracteres.");
    }
    const upperName = cleanName.toUpperCase();
    if (upperName === "OWNER" || upperName === "SUPER_ADMIN" || upperName === "SUPER ADMIN") {
      throw new Error(
        "Nombre de rol reservado: Ningún rol personalizado puede usar el título OWNER o SUPER_ADMIN ni conferir una segunda titularidad.",
      );
    }

    if (!Array.isArray(db.customRoles)) {
      db.customRoles = [];
    }

    const SafeBaseRole: UserRole =
      input.baseRole && !isOwnerRole(input.baseRole) && input.baseRole !== "ADMIN_PRO"
        ? input.baseRole
        : "VIEWER";

    const nowIso = new Date().toISOString();
    const existing = input.id
      ? db.customRoles.find((r) => r.id === input.id)
      : undefined;

    if (existing) {
      existing.name = cleanName;
      existing.description = cleanDesc;
      existing.baseRole = SafeBaseRole;
      existing.modulePermissions = input.modulePermissions ?? {};
      existing.sensitiveFields = input.sensitiveFields ?? [];
      existing.allowedWarehouseIds = input.allowedWarehouseIds ?? [];
      existing.archived = false;
      existing.updatedAt = nowIso;
      existing.updatedByEmail = input.actorEmail;

      // Increment sessionVersion for all staff assigned to this role so changes apply on the very next request
      for (const stf of db.staffAccounts ?? []) {
        if (stf.customRoleId === existing.id) {
          stf.sessionVersion = (stf.sessionVersion ?? 1) + 1;
        }
      }

      outbox.audit({
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        action: "CUSTOM_ROLE_UPDATED",
        entityType: "CustomRole",
        entityId: existing.id,
        summary: `Puesto personalizado "${existing.name}" actualizado por ${input.actorEmail} · Módulos: [${Object.keys(existing.modulePermissions).join(", ")}] · Campos: [${existing.sensitiveFields.join(", ") || "Ninguno"}] · Bodegas: [${existing.allowedWarehouseIds.join(", ") || "Todas"}].`,
      });
      return existing;
    }

    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 28);
    const created: CustomRoleDefinition = {
      id: `role-${slug}-${crypto.randomUUID().slice(0, 4)}`,
      name: cleanName,
      description: cleanDesc || `Puesto personalizado ${cleanName}`,
      baseRole: SafeBaseRole,
      isSystemReserved: false,
      archived: false,
      modulePermissions: input.modulePermissions ?? {},
      sensitiveFields: input.sensitiveFields ?? [],
      allowedWarehouseIds: input.allowedWarehouseIds ?? [],
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedByEmail: input.actorEmail,
    };

    db.customRoles.push(created);

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "CUSTOM_ROLE_CREATED",
      entityType: "CustomRole",
      entityId: created.id,
      summary: `Nuevo puesto personalizado "${created.name}" creado por ${input.actorEmail} · Módulos: [${Object.keys(created.modulePermissions).join(", ") || "Sin permisos iniciales"}] · Bodegas: [${created.allowedWarehouseIds.join(", ") || "Todas"}].`,
    });

    return created;
  });
}

export async function archiveCustomRoleDefinition(input: {
  roleId: string;
  reassignToCustomRoleId?: string | null;
  reassignToBaseRole?: UserRole;
  actorEmail: string;
  actorRole: UserRole;
}) {
  if (!isExecutiveAdminRole(input.actorRole)) {
    throw new Error(
      "Acceso denegado: Solo Super Admin (OWNER) o Admin Pro (ADMIN_PRO) pueden archivar roles.",
    );
  }

  return commerceDb.withTransaction((db, outbox) => {
    if (!Array.isArray(db.customRoles)) db.customRoles = [];
    const target = db.customRoles.find((r) => r.id === input.roleId);
    if (!target) throw new Error("Rol personalizado no encontrado.");
    if (target.isSystemReserved) {
      throw new Error("No se puede archivar un rol reservado del sistema.");
    }

    if (input.reassignToBaseRole && isExecutiveAdminRole(input.reassignToBaseRole)) {
      throw new Error(
        "Escalada de privilegios bloqueada (HIGH-02): No se puede reasignar personal automáticamente a OWNER, SUPER_ADMIN ni ADMIN_PRO al archivar un rol personalizado.",
      );
    }

    const assignedStaff = (db.staffAccounts ?? []).filter(
      (s) =>
        s.customRoleId === target.id &&
        s.id !== CANONICAL_OWNER_ID &&
        !isOwnerRole(s.role),
    );
    const fallbackBaseRole: UserRole =
      input.reassignToBaseRole && !isExecutiveAdminRole(input.reassignToBaseRole)
        ? input.reassignToBaseRole
        : "VIEWER";

    for (const stf of assignedStaff) {
      stf.customRoleId = input.reassignToCustomRoleId ?? null;
      stf.role = fallbackBaseRole;
      stf.sessionVersion = (stf.sessionVersion ?? 1) + 1;
      stf.updatedAt = new Date().toISOString();
    }

    target.archived = true;
    target.updatedAt = new Date().toISOString();
    target.updatedByEmail = input.actorEmail;

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "CUSTOM_ROLE_ARCHIVED",
      entityType: "CustomRole",
      entityId: target.id,
      summary: `Puesto personalizado "${target.name}" archivado por ${input.actorEmail}. Usuarios reasignados: ${assignedStaff.length}.`,
    });

    return { archivedRoleId: target.id, reassignedUsersCount: assignedStaff.length };
  });
}

/**
 * 17. STOREFRONT TELEMETRY & SALES/MARKETING ANALYTICS IN AMERICA/BOGOTA TIMEZONE
 * - Separates Confirmed Sales, Collected Money, and Pending COD Collection.
 * - Tracks pseudonymous funnel (Product View -> Cart -> Begin Checkout -> Confirmed Order).
 * - Tracks WhatsApp and Mercado Libre clicks per product: an external click alone records 0 sales
 *   until a real confirmed order is linked.
 */
export async function recordStorefrontTelemetryEvent(input: {
  sessionHash: string;
  eventType: TelemetryEventType;
  productId?: string | null;
  productHandle?: string | null;
  productTitle?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  deviceType?: "MOBILE" | "TABLET" | "DESKTOP";
  linkedOrderId?: string | null;
  linkedOrderNumber?: string | null;
  isTestTraffic?: boolean;
}) {
  return commerceDb.withTransaction((db) => {
    if (!Array.isArray(db.telemetryEvents)) {
      db.telemetryEvents = [];
    }
    const cleanHash = crypto
      .createHash("sha256")
      .update((input.sessionHash || "anon").trim())
      .digest("hex")
      .slice(0, 20);
    const evt: StorefrontTelemetryEvent = {
      id: `tel-${crypto.randomUUID().slice(0, 8)}`,
      sessionHash: cleanHash,
      eventType: input.eventType,
      productId: input.productId ?? null,
      productHandle: input.productHandle ?? null,
      productTitle: input.productTitle ?? null,
      utmSource: input.utmSource?.trim().slice(0, 64) || null,
      utmMedium: input.utmMedium?.trim().slice(0, 64) || null,
      utmCampaign: input.utmCampaign?.trim().slice(0, 80) || null,
      deviceType: input.deviceType ?? "MOBILE",
      linkedOrderId: input.linkedOrderId ?? null,
      linkedOrderNumber: input.linkedOrderNumber ?? null,
      isTestTraffic: Boolean(input.isTestTraffic),
      createdAt: new Date().toISOString(),
    };
    db.telemetryEvents.unshift(evt);
    if (db.telemetryEvents.length > 2000) {
      db.telemetryEvents.length = 2000;
    }
    return evt;
  });
}

export function formatBogotaDateKey(isoTimestamp: string): string {
  try {
    const d = new Date(isoTimestamp);
    // America/Bogota is permanently UTC-05:00 (no DST)
    const bogotaMs = d.getTime() - 5 * 60 * 60 * 1000;
    return new Date(bogotaMs).toISOString().slice(0, 10);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function computeSalesAndMarketingAnalytics(
  db: CommerceDatabaseState,
  options?: {
    canViewSkuCost?: boolean;
    canViewProfitAndMargin?: boolean;
    allowedWarehouseIds?: string[];
  },
) {
  const canCost = options?.canViewSkuCost ?? true;
  const canProfit = (options?.canViewProfitAndMargin ?? true) && canCost;
  const whFilter = options?.allowedWarehouseIds ?? [];

  // Deduplicate orders by order.id so retries/reloads/duplicate webhooks never double-count
  const uniqueOrdersMap = new Map<string, Order>();
  for (const ord of db.orders ?? []) {
    if (ord.status === "cancelled") continue;
    if (
      whFilter.length > 0 &&
      !ord.allocations.some((a) => whFilter.includes(a.warehouseId))
    ) {
      continue;
    }
    uniqueOrdersMap.set(ord.id, ord);
  }
  const activeOrders = Array.from(uniqueOrdersMap.values());

  // 1. Daily Sales in Bogota Time (America/Bogota)
  const dailyMap = new Map<
    string,
    {
      dateBogota: string;
      ordersCount: number;
      unitsSold: number;
      confirmedSalesCop: number;
      collectedMoneyCop: number;
      pendingCodCollectionCop: number;
      cogsCop: number | null;
      grossProfitCop: number | null;
    }
  >();

  let totalConfirmedSalesCop = 0;
  let totalCollectedMoneyCop = 0;
  let totalPendingCodCollectionCop = 0;

  for (const ord of activeOrders) {
    const dayKey = formatBogotaDateKey(ord.createdAt);
    const isOnlinePaid =
      ord.paymentStatus === "paid" || ord.paymentLifecycleStatus === "APPROVED";
    const isCodOrder = ord.paymentProvider === "CASH_ON_DELIVERY";
    const isCodConfirmed =
      isCodOrder &&
      (ord.codControl?.confirmationStatus === "CONFIRMED_BY_CUSTOMER" ||
        ord.codControl?.confirmationStatus === "CONFIRMED_MANUAL_ADMIN" ||
        ord.status === "processing" ||
        ord.status === "completed");

    if (!isOnlinePaid && !isCodConfirmed) continue;

    const units = ord.items.reduce((acc, it) => acc + it.quantity, 0);
    const itemCost = ord.items.reduce(
      (acc, it) => acc + (it.unitCostSnapshot ?? 0) * it.quantity,
      0,
    );
    const confirmedCop = ord.total;
    const collectedCop = isOnlinePaid
      ? ord.total
      : (ord.paidAmountCop ?? 0);
    const pendingCodCop = isOnlinePaid
      ? 0
      : Math.max(0, ord.remainingBalanceOnDeliveryCop ?? ord.total - (ord.paidAmountCop ?? 0));

    totalConfirmedSalesCop += confirmedCop;
    totalCollectedMoneyCop += collectedCop;
    totalPendingCodCollectionCop += pendingCodCop;

    const row = dailyMap.get(dayKey) ?? {
      dateBogota: dayKey,
      ordersCount: 0,
      unitsSold: 0,
      confirmedSalesCop: 0,
      collectedMoneyCop: 0,
      pendingCodCollectionCop: 0,
      cogsCop: canCost ? 0 : null,
      grossProfitCop: canProfit ? 0 : null,
    };
    row.ordersCount += 1;
    row.unitsSold += units;
    row.confirmedSalesCop += confirmedCop;
    row.collectedMoneyCop += collectedCop;
    row.pendingCodCollectionCop += pendingCodCop;
    if (canCost && row.cogsCop !== null) {
      row.cogsCop += itemCost;
    }
    if (canProfit && row.grossProfitCop !== null) {
      row.grossProfitCop += confirmedCop - itemCost;
    }
    dailyMap.set(dayKey, row);
  }

  const dailySales = Array.from(dailyMap.values()).sort((a, b) =>
    b.dateBogota.localeCompare(a.dateBogota),
  );

  // 2. Storefront Funnel (Pseudonymous Sessions, excluding test traffic)
  const validEvents = (db.telemetryEvents ?? []).filter((e) => !e.isTestTraffic);
  const viewSessions = new Set<string>();
  const cartSessions = new Set<string>();
  const checkoutSessions = new Set<string>();
  const orderSessions = new Set<string>();
  const allMeasuredSessions = new Set<string>();

  for (const evt of validEvents) {
    allMeasuredSessions.add(evt.sessionHash);
    if (evt.eventType === "PRODUCT_VIEW") viewSessions.add(evt.sessionHash);
    if (evt.eventType === "ADD_TO_CART") cartSessions.add(evt.sessionHash);
    if (evt.eventType === "BEGIN_CHECKOUT") checkoutSessions.add(evt.sessionHash);
    if (evt.eventType === "ORDER_CONFIRMED") orderSessions.add(evt.sessionHash);
  }
  for (const ord of activeOrders) {
    const pseudo = `ord-sess-${ord.id}`;
    allMeasuredSessions.add(pseudo);
    viewSessions.add(pseudo);
    cartSessions.add(pseudo);
    checkoutSessions.add(pseudo);
    orderSessions.add(pseudo);
  }

  const measuredCount = allMeasuredSessions.size;
  const viewsCount = viewSessions.size;
  const cartsCount = cartSessions.size;
  const checkoutsCount = checkoutSessions.size;
  const confirmedOrdersSessionsCount = orderSessions.size;

  const storeFunnel = {
    measuredSessionsCount: measuredCount,
    measurementActiveSince:
      validEvents.length > 0
        ? validEvents[validEvents.length - 1]!.createdAt
        : activeOrders.length > 0
          ? activeOrders[activeOrders.length - 1]!.createdAt
          : null,
    productViewSessions: viewsCount,
    addToCartSessions: cartsCount,
    beginCheckoutSessions: checkoutsCount,
    confirmedOrderSessions: confirmedOrdersSessionsCount,
    viewToCartRatePercent:
      viewsCount > 0 ? Number(((cartsCount / viewsCount) * 100).toFixed(1)) : 0,
    cartToCheckoutRatePercent:
      cartsCount > 0 ? Number(((checkoutsCount / cartsCount) * 100).toFixed(1)) : 0,
    checkoutToOrderRatePercent:
      checkoutsCount > 0
        ? Number(((confirmedOrdersSessionsCount / checkoutsCount) * 100).toFixed(1))
        : 0,
    overallWebConversionRatePercent:
      measuredCount > 0
        ? Number(((confirmedOrdersSessionsCount / measuredCount) * 100).toFixed(2))
        : 0,
  };

  // 3. Channels & Campaigns (with explicit "Sin atribución" bucket)
  const channelMap = new Map<
    string,
    {
      channelKey: string;
      source: string;
      campaign: string;
      visitsCount: number;
      ordersCount: number;
      confirmedSalesCop: number;
    }
  >();

  for (const evt of validEvents) {
    const src = evt.utmSource?.trim() || "Sin atribución";
    const cmp = evt.utmCampaign?.trim() || "Sin campaña";
    const key = `${src}::${cmp}`;
    const row = channelMap.get(key) ?? {
      channelKey: key,
      source: src,
      campaign: cmp,
      visitsCount: 0,
      ordersCount: 0,
      confirmedSalesCop: 0,
    };
    row.visitsCount += 1;
    channelMap.set(key, row);
  }

  for (const ord of activeOrders) {
    const src = ord.attributionSource?.trim() || "Sin atribución";
    const cmp = ord.attributionCampaign?.trim() || "Sin campaña";
    const key = `${src}::${cmp}`;
    const row = channelMap.get(key) ?? {
      channelKey: key,
      source: src,
      campaign: cmp,
      visitsCount: 1,
      ordersCount: 0,
      confirmedSalesCop: 0,
    };
    row.ordersCount += 1;
    row.confirmedSalesCop += ord.total;
    channelMap.set(key, row);
  }

  // 4. WhatsApp & Mercado Libre Clicks vs. Linked Confirmed Orders
  // Crucial rule: an external click alone records 0 confirmed sales!
  const externalByProductMap = new Map<
    string,
    {
      productHandle: string;
      productTitle: string;
      whatsappClicks: number;
      whatsappConfirmedOrders: number;
      whatsappSalesCop: number;
      mercadoLibreClicks: number;
      mercadoLibreConfirmedOrders: number;
      mercadoLibreSalesCop: number;
    }
  >();

  for (const prod of db.products) {
    externalByProductMap.set(prod.handle, {
      productHandle: prod.handle,
      productTitle: prod.title,
      whatsappClicks: 0,
      whatsappConfirmedOrders: 0,
      whatsappSalesCop: 0,
      mercadoLibreClicks: 0,
      mercadoLibreConfirmedOrders: 0,
      mercadoLibreSalesCop: 0,
    });
  }

  for (const evt of validEvents) {
    if (evt.eventType !== "WHATSAPP_CLICK" && evt.eventType !== "MERCADOLIBRE_CLICK") {
      continue;
    }
    const handle = evt.productHandle || "quavite-chrome-pro";
    const row = externalByProductMap.get(handle) ?? {
      productHandle: handle,
      productTitle: evt.productTitle || handle,
      whatsappClicks: 0,
      whatsappConfirmedOrders: 0,
      whatsappSalesCop: 0,
      mercadoLibreClicks: 0,
      mercadoLibreConfirmedOrders: 0,
      mercadoLibreSalesCop: 0,
    };
    if (evt.eventType === "WHATSAPP_CLICK") {
      row.whatsappClicks += 1;
    } else {
      row.mercadoLibreClicks += 1;
    }
    externalByProductMap.set(handle, row);
  }

  // Only attribute external sales when a real order in db.orders is linked to WHATSAPP or MERCADOLIBRE
  for (const ord of activeOrders) {
    if (ord.salesChannel !== "WHATSAPP" && ord.salesChannel !== "MERCADOLIBRE") {
      continue;
    }
    for (const item of ord.items) {
      const prod = db.products.find((p) => p.id === item.productId);
      const handle = prod?.handle || "quavite-chrome-pro";
      const row = externalByProductMap.get(handle);
      if (!row) continue;
      if (ord.salesChannel === "WHATSAPP") {
        row.whatsappConfirmedOrders += 1;
        row.whatsappSalesCop += item.lineTotal;
      } else if (ord.salesChannel === "MERCADOLIBRE") {
        row.mercadoLibreConfirmedOrders += 1;
        row.mercadoLibreSalesCop += item.lineTotal;
      }
    }
  }

  return {
    timezone: "America/Bogota",
    revenueSummary: {
      totalConfirmedSalesCop,
      totalCollectedMoneyCop,
      totalPendingCodCollectionCop,
    },
    dailySales,
    storeFunnel,
    channelsAndCampaigns: Array.from(channelMap.values()).sort(
      (a, b) => b.confirmedSalesCop - a.confirmedSalesCop || b.visitsCount - a.visitsCount,
    ),
    whatsappAndMercadoLibre: Array.from(externalByProductMap.values()),
  };
}

/**
 * 18. SIC DATA PRIVACY & MARKETING OPT-OUT CONTROLS (LEY 1581 / HABEAS DATA)
 */
export async function updateCustomerPrivacyAndSicStatus(input: {
  customerId: string;
  operation: "OPT_OUT_MARKETING" | "OPT_IN_MARKETING" | "SIC_SUPPRESSION_ANONYMIZE";
  actorEmail: string;
  actorRole: UserRole;
}) {
  return commerceDb.withTransaction((db, outbox) => {
    const cust = db.customers.find((c) => c.id === input.customerId);
    if (!cust) throw new Error("Cliente no encontrado.");
    const nowIso = new Date().toISOString();

    if (input.operation === "OPT_OUT_MARKETING") {
      cust.marketingConsent = false;
      cust.whatsappConsent = false;
      const emailLower = cust.email.toLowerCase();
      if (!db.unsubscribedEmails.includes(emailLower)) {
        db.unsubscribedEmails.push(emailLower);
      }
      cust.updatedAt = nowIso;
      outbox.audit({
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        action: "CUSTOMER_MARKETING_OPT_OUT",
        entityType: "Customer",
        entityId: cust.id,
        summary: `Cliente ${cust.email} excluido de campañas comerciales (conserva acceso íntegro al rastreo de sus pedidos).`,
      });
      return cust;
    }

    if (input.operation === "OPT_IN_MARKETING") {
      cust.marketingConsent = true;
      cust.whatsappConsent = true;
      const emailLower = cust.email.toLowerCase();
      db.unsubscribedEmails = db.unsubscribedEmails.filter((e) => e !== emailLower);
      cust.updatedAt = nowIso;
      outbox.audit({
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        action: "CUSTOMER_MARKETING_OPT_IN",
        entityType: "Customer",
        entityId: cust.id,
        summary: `Consentimiento comercial reactivado para ${cust.email}.`,
      });
      return cust;
    }

    // SIC_SUPPRESSION_ANONYMIZE: Check if customer has any active unfulfilled order
    const hasPendingOrder = db.orders.some(
      (o) =>
        o.customerId === cust.id &&
        o.status !== "completed" &&
        o.status !== "cancelled" &&
        o.fulfillmentLifecycleStatus !== "DELIVERED",
    );
    if (hasPendingOrder) {
      throw new Error(
        "No se puede anonimizar mientras exista un pedido en tránsito o pendiente de entrega (deber contractual vigente).",
      );
    }

    const oldEmail = cust.email;
    cust.firstName = "Titular Anonimizado";
    cust.lastName = "Ley 1581 SIC";
    cust.email = `anonimizado-${cust.id}@privacidad.videcol.co`;
    cust.phone = "ANONIMIZADO-SIC";
    cust.documentNumber = "ANONIMIZADO-SIC";
    cust.marketingConsent = false;
    cust.whatsappConsent = false;
    cust.leadFormDetails = null;
    cust.internalNotes = `[SIC Ley 1581 · ${nowIso.slice(0, 10)}] Datos personales suprimidos/anonimizados a solicitud del titular.`;
    cust.sicSuppressionRequestedAt = nowIso;
    cust.sicAnonymizedAt = nowIso;
    cust.addresses = [];
    cust.updatedAt = nowIso;

    outbox.audit({
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: "CUSTOMER_SIC_DATA_SUPPRESSED",
      entityType: "Customer",
      entityId: cust.id,
      summary: `Solicitud SIC Ley 1581 procesada para ${oldEmail}: datos personales anonimizados conservando totales contables históricos.`,
    });

    return cust;
  });
}

/**
 * Enforces role-based and warehouse-scoped data minimization for administrative snapshots
 * (SEC-06A & NEW-01). Strips all staff passwords, security PINs, MFA TOTP secrets,
 * cart recovery tokens, and unauthorized customer/order collections.
 */
export function filterAdminSnapshotForSession(
  db: CommerceDatabaseState,
  session: AdminSession,
) {
  const role = session.role;
  const effectiveAccess = resolveEffectiveRolePermissions(session, db.customRoles);
  const whList = effectiveAccess.allowedWarehouseIds;
  const hasWhRestriction = whList.length > 0;
  const isWhAllowed = (whId?: string | null) =>
    !hasWhRestriction || (Boolean(whId) && whList.includes(whId!));

  const hasCustomRole = Boolean(
    session.customRoleId &&
      Array.isArray(db.customRoles) &&
      db.customRoles.some((r) => r.id === session.customRoleId && !r.archived),
  );

  const modPerms = effectiveAccess.modulePermissions;
  const canReadOrders =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.orders?.includes("view"))
      : hasPermission(role, "orders:read"));
  const canWriteOrders =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.orders?.includes("edit") || modPerms.orders?.includes("approve"))
      : hasPermission(role, "orders:write"));
  const canReadPayments =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.payments?.includes("view"))
      : hasPermission(role, "orders:write"));
  const canReadCustomers =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.customers?.includes("view"))
      : hasPermission(role, "customers:read"));
  const canReadAbandonedCarts =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.abandoned_carts?.includes("view"))
      : hasPermission(role, "orders:read"));
  const canReadReviews =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.reviews?.includes("view"))
      : hasPermission(role, "customers:read") || hasPermission(role, "products:read"));
  const canReadPurchasing =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.purchasing?.includes("view"))
      : hasPermission(role, "purchasing:read"));
  const canReadShipping =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.shipping?.includes("view"))
      : hasPermission(role, "shipping:read"));
  const canReadReturns =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.returns?.includes("view"))
      : hasPermission(role, "returns:read"));
  const canReadDiscounts =
    effectiveAccess.isExecutive ||
    (hasCustomRole
      ? Boolean(modPerms.discounts?.includes("view"))
      : hasPermission(role, "discounts:read"));

  const scopedDbForAnalytics: CommerceDatabaseState = hasWhRestriction
    ? {
        ...db,
        orders: db.orders.filter((o) =>
          o.allocations.some((a) => isWhAllowed(a.warehouseId)),
        ),
        inventoryLevels: db.inventoryLevels.filter((l) => isWhAllowed(l.warehouseId)),
      }
    : db;

  const rawAnalytics = computeEnterpriseAnalytics(scopedDbForAnalytics);
  const redactLineMetrics = (
    m: typeof rawAnalytics.byBusinessLine.ALL,
  ): typeof rawAnalytics.byBusinessLine.ALL => {
    if (effectiveAccess.canViewSkuCost && effectiveAccess.canViewProfitAndMargin) {
      return m;
    }
    return {
      ...m,
      cogsCop: 0,
      grossProfitCop: 0,
      grossMarginPercent: 0,
      estimatedContributionCop: 0,
      inventoryValueAtCostCop: 0,
      bestSellingProducts: m.bestSellingProducts.map((row) => ({
        ...row,
        costCop: 0,
        profitCop: 0,
        marginPercent: 0,
      })),
      salesByCategory: m.salesByCategory.map((cat) => ({
        ...cat,
        costCop: 0,
        grossProfitCop: 0,
        marginPercent: 0,
      })),
      salesTrendsByDate: m.salesTrendsByDate.map((tr) => ({
        ...tr,
        costCop: 0,
        grossProfitCop: 0,
      })),
    };
  };

  const safeAnalytics =
    effectiveAccess.canViewSkuCost && effectiveAccess.canViewProfitAndMargin
      ? rawAnalytics
      : {
          ...rawAnalytics,
          totalCogsCop: 0,
          grossProfitCop: 0,
          grossMarginPercent: 0,
          inventoryValuationCostCop: 0,
          byBusinessLine: {
            ALL: redactLineMetrics(rawAnalytics.byBusinessLine.ALL),
            WATER_FILTERS: redactLineMetrics(rawAnalytics.byBusinessLine.WATER_FILTERS),
            ECOLOGICAL_PRODUCTS: redactLineMetrics(
              rawAnalytics.byBusinessLine.ECOLOGICAL_PRODUCTS,
            ),
          },
          salesBySku: rawAnalytics.salesBySku.map((s) => ({
            ...s,
            cogs: 0,
            profit: 0,
            marginPercent: 0,
          })),
        };

  const safeProducts = effectiveAccess.canViewSkuCost
    ? db.products
    : db.products.map((p) => ({
        ...p,
        variants: p.variants.map((v) => ({
          ...v,
          purchaseCost: 0,
          profitMarginPercent: 0,
        })),
      }));

  const filteredInventoryLevels = (
    hasWhRestriction
      ? db.inventoryLevels.filter((l) => isWhAllowed(l.warehouseId))
      : db.inventoryLevels
  ).map((l) => (effectiveAccess.canViewSkuCost ? l : { ...l, unitCost: 0 }));

  const filteredOrders = !canReadOrders
    ? []
    : (hasWhRestriction
        ? db.orders.filter((o) =>
            o.allocations.some((a) => isWhAllowed(a.warehouseId)),
          )
        : db.orders
      )
        .filter(
          (o) =>
            process.env.NODE_TEST_CONTEXT ||
            (o.orderNumber !== "ORD-2026-000008" &&
              o.orderNumber !== "ORD-2026-000002" &&
              !o.items.some(
                (it) =>
                  (it.sku ?? "").toUpperCase().startsWith("TEST-MP") ||
                  it.productId === "prod-test-1500",
              )),
        )
        .map((o) => ({
        ...o,
        ...(effectiveAccess.canViewSkuCost ? {} : { internalCarrierCostCop: 0 }),
        ...(effectiveAccess.canViewCustomerPii
          ? {}
          : {
              customerEmail: "[REDACTADO-RBAC]",
              customerPhone: "[REDACTADO-RBAC]",
              customerDocument: "[REDACTADO-RBAC]",
              shippingAddress: {
                ...o.shippingAddress,
                addressLine1: `${o.shippingAddress.addressLine1.slice(0, 10)}•••`,
                phone: "[REDACTADO-RBAC]",
              },
            }),
        items: effectiveAccess.canViewSkuCost
          ? o.items
          : o.items.map((it) => ({ ...it, unitCostSnapshot: 0 })),
      }));

  const filteredReturns = !canReadReturns
    ? []
    : hasWhRestriction
      ? db.returns.filter((r) => {
          const ord = db.orders.find((o) => o.id === r.orderId);
          return (
            r.items.some((it) => isWhAllowed(it.targetWarehouseId)) ||
            Boolean(ord?.allocations.some((a) => isWhAllowed(a.warehouseId)))
          );
        })
      : db.returns;

  return {
    session,
    effectiveAccess,
    customRoles: db.customRoles ?? [],
    marketingAnalytics: computeSalesAndMarketingAnalytics(db, {
      canViewSkuCost: effectiveAccess.canViewSkuCost,
      canViewProfitAndMargin: effectiveAccess.canViewProfitAndMargin,
      allowedWarehouseIds: whList,
    }),
    wompiConfig: inspectWompiConfiguration({
      runtimeLiveAuthorized: db.wompiRuntimeAuth?.livePaymentsExplicitlyAuthorized,
    }),
    wompiRuntimeAuth: db.wompiRuntimeAuth ?? {
      livePaymentsExplicitlyAuthorized:
        process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED === "true",
      authorizedByEmail: null,
      authorizedAt: null,
    },
    analytics: safeAnalytics,
    warehouses: hasWhRestriction
      ? db.warehouses.filter((w) => isWhAllowed(w.id))
      : db.warehouses,
    suppliers: canReadPurchasing ? db.suppliers : [],
    products: safeProducts,
    inventoryLevels: filteredInventoryLevels,
    inventoryMovements: (hasWhRestriction
      ? db.inventoryMovements.filter((m) => isWhAllowed(m.warehouseId))
      : db.inventoryMovements
    ).slice(0, 200),
    stockTransfers: hasWhRestriction
      ? db.stockTransfers.filter(
          (t) =>
            isWhAllowed(t.sourceWarehouseId) || isWhAllowed(t.destinationWarehouseId),
        )
      : db.stockTransfers,
    purchaseOrders: canReadPurchasing
      ? hasWhRestriction
        ? db.purchaseOrders.filter((po) => isWhAllowed(po.warehouseId))
        : db.purchaseOrders
      : [],
    customers:
      canReadCustomers && effectiveAccess.canViewCustomerPii
        ? db.customers
        : canReadCustomers
          ? db.customers.map((c) => ({
              ...c,
              email: "[REDACTADO-RBAC]",
              phone: "[REDACTADO-RBAC]",
              documentNumber: "[REDACTADO-RBAC]",
              addresses: [],
            }))
          : [],
    orders: filteredOrders,
    payments: canReadPayments && canWriteOrders ? (db.payments ?? []) : [],
    webhookEvents: canReadPayments && canWriteOrders ? (db.webhookEvents ?? []).slice(0, 60) : [],
    abandonedCarts: canReadAbandonedCarts
      ? (db.abandonedCarts ?? []).map(({ recoveryToken: _rt, ...safeCart }) => ({
          ...safeCart,
          ...(effectiveAccess.canViewCustomerPii
            ? {}
            : { customerEmail: "[REDACTADO-RBAC]", customerPhone: null }),
          recoveryToken: "[REDACTED]",
        }))
      : [],
    abandonedCartConfig: db.abandonedCartConfig,
    codSettings: db.codSettings,
    reviews: canReadReviews
      ? (db.reviews ?? [])
          .filter(
            (r) =>
              !r.isTestData &&
              !r.id.startsWith("sim-rev-") &&
              !r.id.startsWith("rev-0") &&
              !r.id.startsWith("rev-eco-"),
          )
          .map((r) =>
            effectiveAccess.canViewCustomerPii
              ? r
              : { ...r, customerEmail: "[REDACTADO-RBAC]" },
          )
      : [],
    staffAccounts: effectiveAccess.isExecutive
      ? (db.staffAccounts ?? []).map(
          ({
            password: _p,
            securityPin: _pin,
            totpSecret: _totp,
            pendingTotpSecret: _ptotp,
            recoveryCodeHashes: _rec,
            ...rest
          }) => ({
            ...rest,
            hasMfaConfigured: Boolean(_totp || _pin),
            totpConfirmed: Boolean(rest.totpAuthenticatorEnrolled ?? (rest.totpConfirmed || _totp)),
            hasPendingTotpQr: Boolean(_ptotp),
            recoveryCodesRemaining: Array.isArray(_rec) ? _rec.length : 0,
          }),
        )
      : [],
    paymentIncidents:
      effectiveAccess.isExecutive || (canReadPayments && canWriteOrders)
        ? (db.paymentIncidents ?? [])
        : [],
    gatewaySyncTelemetry: db.gatewaySyncTelemetry ?? null,
    adminPushSubscriptions: (db.adminPushSubscriptions ?? [])
      .filter((s) => effectiveAccess.isExecutive || s.staffId === session.userId)
      .map(({ endpoint: _ep, p256dh: _k1, auth: _k2, ...safeSub }) => ({
        ...safeSub,
        endpoint: "[PROTECTED]",
        p256dh: "[PROTECTED]",
        auth: "[PROTECTED]",
      })),
    adminPushDeliveries: (db.adminPushDeliveries ?? [])
      .filter((d) => effectiveAccess.isExecutive || d.staffId === session.userId)
      .slice(0, 80)
      .map(({ payloadSnapshot: _ps, ...safeDel }) => safeDel),
    shipments: canReadShipping
      ? hasWhRestriction
        ? db.shipments.filter((s) => isWhAllowed(s.warehouseId))
        : db.shipments
      : [],
    returns: filteredReturns,
    discounts: canReadDiscounts ? db.discounts : [],
    notifications: effectiveAccess.isExecutive || canReadOrders
      ? db.notifications.slice(0, 60)
      : [],
    auditLogs:
      effectiveAccess.isExecutive ||
      (hasCustomRole ? Boolean(modPerms.audit?.includes("view")) : role === "ADMIN")
        ? db.auditLogs.slice(0, 500)
        : [],
  };
}

/**
 * Evaluates authorization, warehouse scope, dispatch readiness, and exact collectible COD
 * balance for a shipping label (SEC-03A, SEC-05B, SEC-05D, HIGH-01).
 */
export function evaluateShippingLabelEligibility(input: {
  shipment: Shipment;
  order?: Order;
  session: AdminSession | null;
  queryToken?: string;
  customRoles?: CustomRoleDefinition[];
}):
  | {
      ok: true;
      isCodToCollect: boolean;
      collectibleBalanceCop: number;
      declaredValueCop: number;
      bannerText: string;
    }
  | {
      ok: false;
      httpStatus: 401 | 403 | 409;
      error: string;
    } {
  const { shipment, order, session, queryToken, customRoles } = input;

  let warehouseScopeAllowed = true;
  let customRoleCanReadLabel = true;
  if (session) {
    const effectiveAccess = resolveEffectiveRolePermissions(session, customRoles);
    try {
      assertWarehouseScope(
        session,
        shipment.warehouseId,
        effectiveAccess.allowedWarehouseIds,
      );
    } catch {
      warehouseScopeAllowed = false;
    }
    const hasCustomRole = Boolean(
      session.customRoleId &&
        Array.isArray(customRoles) &&
        customRoles.some((r) => r.id === session.customRoleId && !r.archived),
    );
    if (hasCustomRole && !effectiveAccess.isExecutive) {
      customRoleCanReadLabel = Boolean(
        effectiveAccess.modulePermissions.shipping?.includes("view") ||
          effectiveAccess.modulePermissions.orders?.includes("view"),
      );
    }
  }

  const adminAuthorized =
    session !== null &&
    warehouseScopeAllowed &&
    customRoleCanReadLabel &&
    (hasPermission(session.role, "shipping:read") ||
      hasPermission(session.role, "orders:read") ||
      Boolean(session.customRoleId));

  const cleanToken = (queryToken ?? "").trim();
  const tokenAuthorized =
    Boolean(cleanToken) &&
    Boolean(order) &&
    verifyOrderTrackingTokenMatch({
      orderNumber: order!.orderNumber,
      customerEmail: order!.customerEmail,
      storedTrackingToken: order!.trackingToken,
      providedToken: cleanToken,
    });

  if (!adminAuthorized && !tokenAuthorized) {
    const httpStatus = session && !warehouseScopeAllowed ? 403 : 401;
    return {
      ok: false,
      httpStatus,
      error:
        session && !warehouseScopeAllowed
          ? `Acceso denegado por alcance de bodega: tu cuenta está asignada a '${session.assignedWarehouseId}' y este envío pertenece a '${shipment.warehouseId}'.`
          : "No autorizado para acceder al rótulo logístico de este envío.",
    };
  }

  if (!order || order.status === "on_hold" || order.status === "cancelled") {
    return {
      ok: false,
      httpStatus: 409,
      error:
        "Generación de rótulo retenida para revisión: el pedido se encuentra en retención (on_hold), cancelado o sin orden válida asociada.",
    };
  }

  const codMode = order.codControl?.codPaymentMode;
  const isCodMode =
    codMode === "COD_FULL_ON_DELIVERY" ||
    codMode === "COD_SHIPPING_PREPAID" ||
    order.paymentProvider === "CASH_ON_DELIVERY";

  if (
    codMode === "COD_SHIPPING_PREPAID" &&
    (order.paidAmountCop ?? 0) < (order.amountDueNowCop ?? order.shippingCost)
  ) {
    return {
      ok: false,
      httpStatus: 409,
      error:
        "Generación de rótulo retenida: falta confirmar el pago anticipado del flete antes de emitir el rótulo de despacho.",
    };
  }

  const collectibleCop = order.remainingBalanceOnDeliveryCop;
  if (
    isCodMode &&
    order.paymentStatus !== "paid" &&
    (typeof collectibleCop !== "number" ||
      !Number.isFinite(collectibleCop) ||
      collectibleCop <= 0)
  ) {
    return {
      ok: false,
      httpStatus: 409,
      error:
        "Generación de rótulo retenida para revisión: el saldo contraentrega a recaudar por la transportadora es desconocido o inconsistente.",
    };
  }

  const isCodToCollect =
    isCodMode &&
    order.paymentStatus !== "paid" &&
    typeof collectibleCop === "number" &&
    collectibleCop > 0;
  const roundedCollectible = isCodToCollect ? Math.round(collectibleCop) : 0;

  return {
    ok: true,
    isCodToCollect,
    collectibleBalanceCop: roundedCollectible,
    declaredValueCop: Math.round(shipment.declaredValue),
    bannerText: isCodToCollect
      ? `COBRAR AL DESTINATARIO: $${roundedCollectible.toLocaleString("es-CO")} COP`
      : "PAGO YA CONFIRMADO — NO COBRAR AL ENTREGAR",
  };
}


