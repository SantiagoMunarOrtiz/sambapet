/**
 * Enterprise Commerce Domain Types — Quavite Colombia (COP)
 * Covers Products, BOM Bundles, Multi-Warehouse Inventory Ledger, Suppliers,
 * Purchase Orders, Orders, Payments (Wompi / Mercado Pago), Shipments,
 * Colombian Carrier Adapters, Returns (RMA), CRM, Discounts, RBAC & Real-Time Events.
 */

export type UserRole =
  | "OWNER"
  | "SUPER_ADMIN"
  | "ADMIN_PRO"
  | "ADMIN"
  | "SALES_MANAGER"
  | "INVENTORY_MANAGER"
  | "WAREHOUSE_OPERATOR"
  | "SUPPORT"
  | "MARKETING"
  | "VIEWER"
  | "SERVICE_ACCOUNT";

export type AdminModuleId =
  | "dashboard"
  | "products"
  | "inventory"
  | "orders"
  | "shipping"
  | "returns"
  | "customers"
  | "reviews"
  | "abandoned_carts"
  | "analytics"
  | "settings"
  | "payments"
  | "warehouses"
  | "purchasing"
  | "discounts"
  | "audit";

export type RoleActionPermission =
  | "view"
  | "create"
  | "edit"
  | "approve"
  | "void"
  | "export";

export type SensitiveFieldPermission =
  | "field:sku_cost"
  | "field:profit_and_margin"
  | "field:marketing_spend"
  | "field:customer_pii"
  | "field:payment_secrets";

export interface CustomRoleDefinition {
  id: string;
  name: string;
  description: string;
  baseRole: UserRole;
  isSystemReserved?: boolean;
  archived: boolean;
  modulePermissions: Partial<Record<AdminModuleId, RoleActionPermission[]>>;
  sensitiveFields: SensitiveFieldPermission[];
  allowedWarehouseIds: string[];
  createdAt: string;
  updatedAt: string;
  updatedByEmail: string;
}

export type TelemetryEventType =
  | "PRODUCT_VIEW"
  | "ADD_TO_CART"
  | "BEGIN_CHECKOUT"
  | "ORDER_CONFIRMED"
  | "WHATSAPP_CLICK"
  | "MERCADOLIBRE_CLICK";

export interface StorefrontTelemetryEvent {
  id: string;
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
  createdAt: string;
}

export interface StaffAccount {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  customRoleId?: string | null;
  assignedWarehouseId: string | null;
  active: boolean;
  password?: string;
  securityPin?: string;
  totpSecret?: string;
  totpConfirmed?: boolean;
  recoveryCodeHashes?: string[];
  lastUsedTotpStep?: number;
  sessionVersion?: number;
  credentialVersion?: number;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type BusinessLine = "WATER_FILTERS" | "ECOLOGICAL_PRODUCTS";

export const BUSINESS_LINE_LABELS: Record<BusinessLine, string> = {
  WATER_FILTERS: "Filtros de agua",
  ECOLOGICAL_PRODUCTS: "Desechables ecológicos",
};

export interface ProductCardVisualConfig {
  backgroundColor: string;
  imageScale: number;
  imagePositionX: number;
  imagePositionY: number;
  objectFit?: "contain" | "cover";
}

export interface ProductSustainabilityInfo {
  isCompostable: boolean;
  compostabilityType?:
    | "HOME_COMPOSTABLE"
    | "INDUSTRIAL_COMPOSTABLE"
    | "BIODEGRADABLE"
    | "REUSABLE_ECOLOGICAL"
    | null;
  certificationStandard?: string | null;
  materialBase?: string | null;
}

export type ProductType =
  | "SIMPLE"
  | "VARIABLE"
  | "REPLACEMENT_PART"
  | "BUNDLE"
  | "KIT"
  | "NON_TRACKED"
  | "PREORDER"
  | "BACKORDER_ENABLED";

export type ProductStatus = "ACTIVE" | "DRAFT" | "ARCHIVED";

export type MovementCategory =
  | "INITIAL_STOCK"
  | "PURCHASE_RECEIPT"
  | "SALE_RESERVATION"
  | "RESERVATION_RELEASE"
  | "SALE_COMMIT"
  | "FULFILLMENT_DEDUCTION"
  | "MANUAL_ADJUSTMENT"
  | "CYCLE_COUNT_RECONCILIATION"
  | "TRANSFER_OUT"
  | "TRANSFER_IN"
  | "DAMAGE_CLASSIFICATION"
  | "QUALITY_CONTROL_HOLD"
  | "QUALITY_CONTROL_RELEASE"
  | "SAFETY_STOCK_ALLOCATION"
  | "RETURN_RESTOCK"
  | "RETURN_DAMAGED";

export type StockTransferStatus =
  | "draft"
  | "approved"
  | "preparing"
  | "in_transit"
  | "partially_received"
  | "received"
  | "cancelled";

export type PurchaseOrderStatus =
  | "draft"
  | "approved"
  | "ordered"
  | "partially_received"
  | "received"
  | "cancelled";

export type OrderStatus =
  | "draft"
  | "pending_payment"
  | "paid"
  | "processing"
  | "partially_fulfilled"
  | "fulfilled"
  | "completed"
  | "cancelled"
  | "on_hold";

export type PaymentStatus =
  | "pending"
  | "on_hold"
  | "partially_paid"
  | "authorized"
  | "paid"
  | "partially_refunded"
  | "refunded"
  | "failed"
  | "expired"
  | "disputed";

export type PaymentLifecycleStatus =
  | "CREATED"
  | "PENDING"
  | "PARTIALLY_PAID"
  | "APPROVED"
  | "DECLINED"
  | "EXPIRED"
  | "REFUNDED"
  | "PARTIALLY_REFUNDED";

export type FulfillmentStatus =
  | "unfulfilled"
  | "processing"
  | "packed"
  | "shipped"
  | "delivered"
  | "partially_fulfilled"
  | "fulfilled"
  | "cancelled"
  | "returned";

export type OrderFulfillmentLifecycleStatus =
  | "UNFULFILLED"
  | "PROCESSING"
  | "PACKED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "RETURNED";

export type ShipmentStatus =
  | "ORDER_CONFIRMED"
  | "PREPARING_ORDER"
  | "PACKAGE_READY"
  | "SHIPPING_LABEL_CREATED"
  | "PICKED_UP_BY_CARRIER"
  | "IN_TRANSIT"
  | "SORTING_FACILITY"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "DELAYED"
  | "DELIVERY_EXCEPTION"
  | "INCORRECT_ADDRESS"
  | "FAILED_DELIVERY_ATTEMPT"
  | "RETURNED_TO_SENDER"
  | "LOST"
  | "CANCELLED";

export type ReturnStatus =
  | "requested"
  | "under_review"
  | "approved"
  | "rejected"
  | "in_transit"
  | "received"
  | "inspecting"
  | "completed"
  | "cancelled";

export type DiscountType =
  | "PERCENTAGE"
  | "FIXED_AMOUNT"
  | "FREE_SHIPPING"
  | "BUNDLE_PROMOTION"
  | "WHOLESALE";

export type RealtimeEventName =
  | "inventory.updated"
  | "inventory.low_stock"
  | "inventory.out_of_stock"
  | "inventory.reservation_expired"
  | "order.created"
  | "order.payment_updated"
  | "order.fulfillment_updated"
  | "shipment.created"
  | "shipment.tracking_updated"
  | "shipment.delivered"
  | "shipment.exception"
  | "purchase_order.received";

export interface DimensionsCm {
  length: number;
  width: number;
  height: number;
}

export interface ProductBundleComponent {
  id: string;
  bundleProductId: string;
  bundleVariantId: string;
  componentVariantId: string;
  componentSku: string;
  componentTitle: string;
  quantityRequired: number;
}

export interface EnterpriseVariant {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  supplierSku: string | null;
  title: string;
  selectedOptions: Array<{ name: string; value: string }>;
  purchaseCost: number; // COP
  costIncomplete?: boolean;
  sellingPrice: number; // COP
  compareAtPrice: number | null; // COP
  promotionalPrice: number | null; // COP
  profitMarginPercent: number;
  currencyCode: "COP";
  weightGrams: number;
  dimensionsCm: DimensionsCm;
  requiresShipping: boolean;
  availableForSale: boolean;
  imageUrl: string | null;
  /** Explicit stock unit label (e.g., "unidad", "paquete x 50 uds", "cartucho") */
  stockUnitLabel?: string;
  /** Explicit pack-to-unit conversion factor (e.g., 1 for base unit, 10 for box of 10 packs) */
  unitsPerPack?: number;
  /** Optional base variant ID if this pack draws stock directly from a base unit variant */
  baseStockVariantId?: string | null;
}

export interface EnterpriseProduct {
  id: string;
  reference: string; // FIL-001, CAR-001, KIT-001, ECO-001
  handle: string;
  title: string;
  description: string;
  descriptionHtml: string;
  seoTitle: string | null;
  seoDescription: string | null;
  brand: string;
  /** Required business line independent from category */
  businessLine: BusinessLine;
  category: string;
  subcategory: string;
  supplierId: string | null;
  productType: ProductType;
  status: ProductStatus;
  manufacturerReference: string | null;
  manufacturerName?: string | null;
  distributorName?: string | null;
  taxRatePercent: number;
  trackInventory: boolean;
  allowBackorder: boolean;
  tags: string[];
  collections: string[];
  images: Array<{ url: string; altText: string | null; width: number; height: number }>;
  videoUrls: string[];
  options: Array<{ name: string; values: string[] }>;
  variants: EnterpriseVariant[];
  bundleComponents: ProductBundleComponent[];
  cardConfig?: ProductCardVisualConfig;
  sustainability?: ProductSustainabilityInfo;
  technicalSpecs: string | null; // maps to storefront ingredients accordion
  installationGuide: string | null; // maps to storefront feedingGuide accordion
  capacityInfo: string | null; // maps to storefront additionalInfo accordion
  warrantyInfo: string | null;
  compatibility: string[];
  documentationUrls: string[];
  /** Optional external Mercado Libre marketplace listing URL & toggle */
  mercadoLibreUrl?: string | null;
  mercadoLibreEnabled?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Warehouse {
  id: string;
  code: string; // BOG-01, MED-01, CAL-01
  name: string;
  address: string;
  city: string;
  department: string;
  country: string;
  status: "ACTIVE" | "INACTIVE";
  priority: number;
  storageLocations: string[];
  fulfillmentCapabilities: string[];
  createdAt: string;
  updatedAt: string;
}

export interface InventoryLevel {
  id: string;
  variantId: string;
  productId: string;
  sku: string;
  warehouseId: string;
  locationCode: string;
  /** Physical quantity currently held: onHand = available + committed + unavailable */
  onHand: number;
  /** Quantity available for immediate sale */
  available: number;
  /** Quantity allocated to confirmed/paid orders awaiting dispatch */
  committed: number;
  /** Total unavailable = reserved + damaged + qualityControl + safetyStock */
  unavailable: number;
  /** Temporarily held stock during active checkout reservation */
  reserved: number;
  /** Damaged physical stock */
  damaged: number;
  /** Stock under quality control inspection */
  qualityControl: number;
  /** Protected safety buffer */
  safetyStock: number;
  /** Expected from approved POs or in-transit warehouse transfers (NOT in onHand) */
  incoming: number;
  reorderPoint: number;
  reorderQuantity: number;
  unitCost: number;
  updatedAt: string;
}

export interface InventoryMovement {
  id: string;
  reference: string; // MOV-2026-000001
  productId: string;
  variantId: string;
  sku: string;
  productTitle?: string;
  businessLine?: BusinessLine;
  warehouseId: string;
  previousOnHand: number;
  newOnHand: number;
  previousAvailable: number;
  newAvailable: number;
  quantityDelta: number;
  unitCostSnapshot?: number;
  category: MovementCategory;
  reason: string;
  relatedDocumentId: string | null;
  relatedDocumentRef: string | null;
  userResponsible: string;
  timestamp: string;
  correlationId: string;
  transactionReference: string;
}

export interface InventoryReservation {
  id: string;
  cartId: string | null;
  orderId: string | null;
  variantId: string;
  sku: string;
  warehouseId: string;
  quantity: number;
  status: "ACTIVE" | "COMMITTED" | "EXPIRED" | "RELEASED";
  expiresAt: string;
  createdAt: string;
}

export interface StockTransferLine {
  id: string;
  variantId: string;
  sku: string;
  productTitle: string;
  variantTitle: string;
  quantityRequested: number;
  quantityShipped: number;
  quantityReceived: number;
  quantityDamaged: number;
}

export interface StockTransfer {
  id: string;
  reference: string; // TRF-2026-000001
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  status: StockTransferStatus;
  notes: string | null;
  createdBy: string;
  approvedBy: string | null;
  lines: StockTransferLine[];
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  code: string;
  companyName: string;
  contactPerson: string;
  email: string;
  telephone: string;
  address: string;
  city: string;
  country: string;
  currency: string;
  leadTimeDays: number;
  purchaseConditions: string;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
}

export interface PurchaseOrderLine {
  id: string;
  variantId: string;
  sku: string;
  supplierSku: string;
  productTitle: string;
  variantTitle: string;
  quantityOrdered: number;
  quantityReceived: number;
  quantityDamaged: number;
  unitCost: number;
  taxRatePercent: number;
}

export interface PurchaseOrder {
  id: string;
  reference: string; // PO-2026-000001
  supplierId: string;
  warehouseId: string;
  status: PurchaseOrderStatus;
  currency: string;
  subtotal: number;
  taxTotal: number;
  additionalCosts: number;
  total: number;
  expectedDeliveryDate: string;
  notes: string | null;
  approvedBy: string | null;
  lines: PurchaseOrderLine[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAddress {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  neighborhood?: string;
  city: string;
  department: string;
  postalCode?: string;
  country: string;
  isDefault: boolean;
}

export type CustomerTierLevel = "PRO" | "NORMAL" | "INTERESADO";

export type CustomerOriginType =
  | "COMPRADOR_TIENDA"
  | "FORMULARIO_WEB"
  | "COMPRADOR_Y_FORMULARIO"
  | "MANUAL_ADMIN";

export interface CustomerLeadFormDetails {
  inquiryId: string;
  submittedAt: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  productType: string;
  volume: string;
  message: string;
}

export interface Customer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  documentType: "CC" | "NIT" | "CE" | "Pasaporte";
  documentNumber: string;
  companyName: string | null;
  isWholesale: boolean;
  marketingConsent: boolean;
  whatsappConsent: boolean;
  tags: string[];
  segments: string[];
  internalNotes: string | null;
  totalOrders: number;
  totalSpentCop: number;
  customerOrigin?: CustomerOriginType;
  customerTier?: CustomerTierLevel;
  tierOverride?: CustomerTierLevel | null;
  leadFormDetails?: CustomerLeadFormDetails | null;
  archived?: boolean;
  archivedAt?: string | null;
  sicSuppressionRequestedAt?: string | null;
  sicAnonymizedAt?: string | null;
  addresses: CustomerAddress[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  variantId: string;
  sku: string;
  productTitle: string;
  variantTitle: string;
  businessLineSnapshot?: BusinessLine;
  categorySnapshot?: string;
  presentationSnapshot?: string;
  stockUnitLabelSnapshot?: string;
  unitsPerPackSnapshot?: number;
  imageUrl: string | null;
  quantity: number;
  fulfilledQuantity: number;
  returnedQuantity: number;
  unitCostSnapshot: number;
  costIncompleteSnapshot?: boolean;
  unitPriceSnapshot: number;
  discountSnapshot: number;
  allocatedShippingCop?: number;
  allocatedPaymentFeeCop?: number;
  refundedAmountCop?: number;
  taxRateSnapshot: number;
  lineTotal: number;
  isBundle: boolean;
}

export interface OrderInventoryAllocation {
  id: string;
  orderItemId: string;
  variantId: string;
  sku: string;
  warehouseId: string;
  quantity: number;
  status: "RESERVED" | "COMMITTED" | "FULFILLED" | "RELEASED";
}

export interface OrderEvent {
  id: string;
  type: string;
  title: string;
  description: string;
  actor: string;
  createdAt: string;
}

export type CodPaymentMode =
  | "FULL_PREPAID"
  | "COD_SHIPPING_PREPAID"
  | "COD_FULL_ON_DELIVERY";

export type CodConfirmationStatus =
  | "AWAITING_CONFIRMATION"
  | "CONFIRMED_BY_CUSTOMER"
  | "CONFIRMED_MANUAL_ADMIN"
  | "CONFIRMATION_REJECTED";

export type CodDeliveryLifecycleStatus =
  | "AWAITING_CONFIRMATION"
  | "AWAITING_SHIPPING_PAYMENT"
  | "READY_FOR_DISPATCH"
  | "IN_TRANSIT"
  | "DELIVERY_ATTEMPT_FAILED"
  | "RESCHEDULING_REQUESTED"
  | "REFUSED"
  | "RETURNING_TO_SENDER"
  | "RETURNED"
  | "DELIVERED"
  | "COD_COLLECTION_CONFIRMED";

export type CodCarrierSettlementStatus =
  | "NOT_APPLICABLE"
  | "COLLECTION_PENDING"
  | "COLLECTED_BY_CARRIER_SETTLEMENT_PENDING"
  | "SETTLEMENT_RECEIVED_BY_MERCHANT";

export interface OrderCodControlInfo {
  codPaymentMode: CodPaymentMode;
  preferredCarrierCode: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO";
  confirmationStatus: CodConfirmationStatus;
  confirmationChannel: "MANUAL_ADMIN" | "WHATSAPP_MANUAL" | "PHONE_CALL" | "API_UNCONFIGURED";
  confirmedAt: string | null;
  confirmedBy: string | null;
  shippingPrepaymentRequired: boolean;
  shippingPrepaidAmountCop: number;
  shippingPrepaidAt: string | null;
  shippingPrepaidTransactionRef: string | null;
  amountDueNowCop: number;
  paidAmountCop: number;
  remainingBalanceOnDeliveryCop: number;
  codDeliveryStatus: CodDeliveryLifecycleStatus;
  carrierSettlementStatus: CodCarrierSettlementStatus;
  carrierSettlementRef: string | null;
  carrierSettledAt: string | null;
  outboundCarrierCostCop: number;
  returnCarrierCostCop: number;
  codCollectionFeeCop: number;
  customerDeliveryHistory: {
    classification: "KNOWN_GOOD" | "HAS_REFUSALS" | "UNKNOWN_HISTORY";
    previousDeliveredCount: number;
    previousRefusedCount: number;
    unresolvedIssuesCount: number;
    carrierPortalProbabilityScore: number | null;
    reviewedByAdmin: boolean;
    reviewedByEmail: string | null;
    reviewedAt: string | null;
    reviewNotes: string | null;
  };
  returnRestockApproved: boolean;
  returnInspectedAt: string | null;
  advancePaymentRefundPolicyNote: string | null;
}

export interface CodWorkflowSettings {
  preferredCodCarrier: "COORDINADORA";
  coordinadoraApiConfigured: boolean;
  automatedMessagingConfigured: boolean;
  requireOrderConfirmationBeforeDispatch: boolean;
  allowShippingPrepaymentOption: boolean;
  allowFullCodWithoutAdvance: boolean;
  defaultRequireShippingAdvanceForCod: boolean;
  cancellationAndAdvanceRefundPolicy: string;
}

export type ReviewModerationStatus =
  | "PUBLISHED"
  | "PENDING_MODERATION"
  | "REJECTED"
  | "ARCHIVED_UNVERIFIED";

export interface CustomerReview {
  id: string;
  productId: string;
  productHandle: string;
  productTitle: string;
  variantTitle: string;
  businessLine: BusinessLine;
  category: string;
  rating: number;
  title: string;
  comment: string;
  customerDisplayName: string;
  customerEmail: string;
  city: string;
  orderId: string | null;
  orderNumber: string | null;
  orderItemId?: string | null;
  /** True ONLY when an actual qualifying order in db.orders supports it */
  verifiedPurchase: boolean;
  /** Origin classification separating real store purchases from demo/historical seeds */
  reviewOrigin?: "VERIFIED_STORE_ORDER" | "EXTERNAL_MARKETPLACE_IMPORT" | "DEMO_SIMULATION";
  /** True ONLY for isolated QA / staging synthetic fixtures; never shown in production */
  isTestData?: boolean;
  adminResponse?: string | null;
  adminRespondedAt?: string | null;
  status: ReviewModerationStatus;
  photoUrl?: string | null;
  photoCaption?: string | null;
  helpfulCount: number;
  createdAt: string;
  updatedAt: string;
}

export type TransferChannelCode = "NEQUI" | "LLAVE_BREB" | "DAVIPLATA" | "BANCOLOMBIA";

export interface OrderTransferReconciliationInfo {
  status: "PENDING_VERIFICATION" | "VERIFIED_APPROVED" | "ON_HOLD_REVIEW";
  channel: TransferChannelCode;
  channelLabel: string;
  recipientName: string;
  recipientNit: string;
  recipientAccountLabel: string;
  recipientAccountIdentifier: string;
  instructions: string;
  expectedAmountCop: number;
  confirmedAmountCop: number | null;
  bankMovementReference: string | null;
  confirmedByEmail: string | null;
  confirmedByRole: UserRole | null;
  confirmedAt: string | null;
  reviewReason: string | null;
}

export interface Order {
  id: string;
  orderNumber: string; // ORD-2026-000001
  trackingToken: string; // Signed/cryptographic token for /rastrear
  checkoutIdempotencyKey?: string | null;
  reservationExpiresAt?: string | null;
  transferChannel?: TransferChannelCode | null;
  transferReconciliation?: OrderTransferReconciliationInfo | null;
  source: "ONLINE" | "MANUAL" | "DRAFT" | "WHOLESALE" | "QUOTATION";
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerDocument: string;
  shippingAddress: CustomerAddress;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentLifecycleStatus?: PaymentLifecycleStatus;
  fulfillmentStatus: FulfillmentStatus;
  fulfillmentLifecycleStatus?: OrderFulfillmentLifecycleStatus;
  currencyCode: "COP";
  subtotal: number;
  discountTotal: number;
  discountCode: string | null;
  taxTotal: number;
  shippingCost: number;
  /** Internal carrier expense tracked even when customer gets Free Shipping ($0 COP) */
  internalCarrierCostCop?: number;
  total: number;
  /** Amount payable online immediately at checkout */
  amountDueNowCop?: number;
  /** Amount already paid online */
  paidAmountCop?: number;
  /** Cumulative amount refunded via payment gateway across completed RMAs */
  refundedAmountCop?: number;
  /** Remaining balance to collect upon delivery (0 for full prepaid orders) */
  remainingBalanceOnDeliveryCop?: number;
  /** Marks synthetic or Vercel Preview test orders so they remain isolated from production metrics */
  isTestOrder?: boolean;
  codControl?: OrderCodControlInfo;
  paymentProvider: "WOMPI" | "MERCADO_PAGO" | "MANUAL_TRANSFER" | "CASH_ON_DELIVERY";
  paymentMethodLabel: string;
  paymentTransactionRef: string;
  externalProviderRef: string | null;
  invoiceReference: string | null;
  notes: string | null;
  internalNotes: string | null;
  tags: string[];
  items: OrderItem[];
  allocations: OrderInventoryAllocation[];
  timeline: OrderEvent[];
  shipmentIds: string[];
  returnIds: string[];
  salesChannel?: "WEB_CHECKOUT" | "WHATSAPP" | "MERCADOLIBRE" | "ADMIN_MANUAL";
  attributionSource?: string | null;
  attributionMedium?: string | null;
  attributionCampaign?: string | null;
  attributionDevice?: "MOBILE" | "TABLET" | "DESKTOP" | null;
  /** Customer-chosen cartridge replenishment reminder cadence in days (90, 180, or 365) */
  cartridgeReplenishmentReminderDays?: 90 | 180 | 365 | null;
  /** Scheduled ISO timestamp for the cartridge replenishment reminder */
  cartridgeReplenishmentScheduledFor?: string | null;
  /** ISO timestamp when the cartridge replenishment reminder was dispatched */
  cartridgeReplenishmentSentAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentPackage {
  id: string;
  packageType: "CAJA_ESTANDAR" | "CAJA_KIT_FAMILIAR" | "SOBRE_RECAMBIO";
  weightGrams: number;
  dimensionsCm: DimensionsCm;
  contents: Array<{ sku: string; title: string; quantity: number }>;
}

export interface ShipmentTrackingEvent {
  id: string;
  externalEventId: string;
  normalizedStatus: ShipmentStatus;
  rawCarrierStatus: string;
  title: string;
  description: string;
  locationCity: string | null;
  occurredAt: string;
  recordedAt: string;
}

export interface Shipment {
  id: string;
  shipmentReference: string; // SHP-2026-000001
  orderId: string;
  orderNumber: string;
  warehouseId: string;
  warehouseName: string;
  customerName: string;
  customerPhone: string;
  destinationCity: string;
  destinationDepartment: string;
  destinationAddress: string;
  carrierCode: "ENVIA" | "COORDINADORA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL";
  carrierName: string;
  carrierService: string;
  externalCarrierShipmentId: string | null;
  trackingNumber: string | null; // Real carrier guide number (never fabricated)
  trackingUrl: string | null;
  shippingLabelUrl: string | null;
  status: ShipmentStatus;
  dispatchedAt: string | null;
  estimatedDeliveryAt: string | null;
  actualDeliveryAt: string | null;
  shippingCost: number;
  declaredValue: number;
  syncStatus: "ACTIVE_API" | "MANUAL_MODE" | "ERROR";
  lastSyncedAt: string | null;
  proofOfDeliveryUrl: string | null;
  internalNotes: string | null;
  packages: ShipmentPackage[];
  events: ShipmentTrackingEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface ReturnItem {
  id: string;
  orderItemId: string;
  variantId: string;
  sku: string;
  productTitle: string;
  quantityRequested: number;
  quantityApproved: number;
  unitPrice: number;
  condition: "PENDING_INSPECTION" | "SEALED_NEW" | "OPEN_BOX" | "DAMAGED" | "USED_CARTRIDGE";
  restockDecision: "PENDING" | "RESTOCK_AVAILABLE" | "QUARANTINE_DAMAGED" | "DO_NOT_RESTOCK";
  targetWarehouseId: string | null;
}

export interface ReturnRequest {
  id: string;
  rmaReference: string; // RMA-2026-000001
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  status: ReturnStatus;
  reason: string;
  customerComments: string | null;
  rejectionReason: string | null;
  inspectionNotes: string | null;
  resolutionType: "REFUND" | "PARTIAL_REFUND" | "EXCHANGE";
  returnCarrier: string | null;
  returnTrackingNumber: string | null;
  refundAmountCop: number;
  items: ReturnItem[];
  createdAt: string;
  updatedAt: string;
}

export interface Discount {
  id: string;
  code: string;
  title: string;
  description: string;
  type: DiscountType;
  value: number;
  minPurchaseAmountCop: number;
  minQuantity: number;
  appliesToProductIds: string[];
  appliesToCollections: string[];
  /** Optional list of individual SKUs eligible for this coupon (e.g. ["FIL-001-IND", "CAR-001-UNI"] for VIDECOL5) */
  eligibleSkus?: string[];
  /** Exclude packs, multi-unit presentations, and BOM bundles from the discount calculation */
  excludePacksAndBundles?: boolean;
  /** Exclude wholesale / B2B (NIT) orders from using this retail coupon */
  excludeWholesale?: boolean;
  customerEligibility: "ALL" | "WHOLESALE_ONLY" | "REPEAT_CUSTOMERS";
  allowStacking: boolean;
  usageLimit: number | null;
  usageCount: number;
  startsAt: string;
  expiresAt: string | null;
  active: boolean;
  createdAt: string;
}

export interface SystemNotification {
  id: string;
  idempotencyKey: string;
  channel: "IN_APP" | "EMAIL" | "WHATSAPP" | "SMS";
  recipient: string;
  eventTrigger: RealtimeEventName;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface RealtimeEventPayload<T = unknown> {
  id: string;
  event: RealtimeEventName;
  version: number;
  timestamp: string;
  data: T;
}

export interface PaymentStateTransition {
  fromState: PaymentLifecycleStatus | null;
  toState: PaymentLifecycleStatus;
  reason: string;
  actor: string;
  externalTransactionId: string | null;
  timestamp: string;
}

export type WompiEnvironmentMode = "PRODUCTION" | "SANDBOX";

export type PaymentSettlementStatus =
  | "PENDING_APPROVAL"
  | "AWAITING_WOMPI_PAYOUT"
  | "SETTLED_TO_MERCHANT_BANK"
  | "NOT_APPLICABLE";

export interface WompiRuntimeAuthorizationState {
  livePaymentsExplicitlyAuthorized: boolean;
  authorizedByEmail: string | null;
  authorizedAt: string | null;
}

export interface PaymentTransaction {
  id: string;
  orderId: string;
  orderNumber: string;
  reference: string;
  provider: "WOMPI" | "MERCADO_PAGO" | "MANUAL_TRANSFER" | "CASH_ON_DELIVERY";
  environment?: WompiEnvironmentMode;
  externalTransactionId: string | null;
  paymentMethodType: string;
  amountCop: number;
  amountInCents: number;
  currencyCode: "COP";
  integritySignature: string;
  status: PaymentLifecycleStatus;
  settlementStatus?: PaymentSettlementStatus;
  disbursementReference?: string | null;
  settledAt?: string | null;
  finalizedAt?: string | null;
  merchantId?: string | null;
  merchantLegalName?: string | null;
  history: PaymentStateTransition[];
  reconciliationAttempts: number;
  lastReconciledAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookEventLog {
  id: string;
  eventId: string;
  provider: "WOMPI" | "MERCADO_PAGO";
  eventType: string;
  reference: string | null;
  externalTransactionId: string | null;
  statusReceived: string | null;
  amountInCents: number | null;
  currency: string | null;
  signatureValid: boolean;
  processed: boolean;
  duplicateIgnored: boolean;
  errorMessage: string | null;
  receivedAt: string;
}

export type AbandonedCartStatus =
  | "ACTIVE"
  | "ABANDONED"
  | "RECOVERED"
  | "CONVERTED"
  | "UNSUBSCRIBED"
  | "EXPIRED";

export type RecoveryReminderStage = 1 | 2 | 3;

export interface AbandonedCartItem {
  variantId: string;
  productId: string;
  sku: string;
  productTitle: string;
  variantTitle: string;
  quantity: number;
  unitPriceCop: number;
  imageUrl: string | null;
}

export interface RecoveryEmailRecord {
  id: string;
  cartId: string;
  stage: RecoveryReminderStage;
  recipientEmail: string;
  subject: string;
  status: "SCHEDULED" | "SENT" | "DELIVERED" | "FAILED" | "CANCELLED";
  scheduledFor: string;
  sentAt: string | null;
  deliveredAt: string | null;
  failureReason: string | null;
  retryCount: number;
  messageId: string | null;
  idempotencyKey: string;
}

export interface AbandonedCart {
  id: string;
  sessionId: string;
  customerId: string | null;
  customerEmail: string;
  customerName: string;
  customerPhone: string | null;
  marketingConsent: boolean;
  consentTimestampIso?: string | null;
  consentTextVersion?: string | null;
  consentScope?: string | null;
  unsubscribed: boolean;
  unsubscribedAt?: string | null;
  status: AbandonedCartStatus;
  items: AbandonedCartItem[];
  subtotalCop: number;
  totalQuantity: number;
  recoveryToken: string;
  remindersSent: RecoveryReminderStage[];
  scheduledEmails: RecoveryEmailRecord[];
  lastActivityAt: string;
  abandonedAt: string | null;
  recoveredAt: string | null;
  convertedOrderId: string | null;
  convertedOrderNumber: string | null;
  recoveredRevenueCop: number;
  createdAt: string;
  updatedAt: string;
}

export interface AbandonedCartConfig {
  inactivityThresholdMinutes: number;
  firstReminderHours: number;
  secondReminderHours: number;
  finalReminderHours: number;
  maxRetries: number;
}
