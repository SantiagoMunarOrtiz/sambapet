"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  adminAdjustInventoryAction,
  adminAppendTrackingEventAction,
  adminArchiveCustomRoleAction,
  adminClearOperationalDataAction,
  adminConfirmCodOrderAction,
  adminCreateDiscountAction,
  adminCreateProductAction,
  adminCreatePurchaseOrderAction,
  adminCreateReturnAction,
  adminCreateShipmentAction,
  adminCreateSupplierAction,
  adminCreateTransferAction,
  adminCreateWarehouseAction,
  adminDeleteCustomerAction,
  adminDeleteDiscountAction,
  adminDeleteOrderAction,
  adminDeleteProductAction,
  adminDeleteStaffAccountAction,
  adminDeleteSupplierAction,
  adminDeleteWarehouseAction,
  adminImportReviewsAction,
  adminInspectReturnAction,
  adminMarkPaymentSettledInBankAction,
  adminModerateReviewAction,
  adminPrepareOrConfirmTotpEnrollmentAction,
  adminProcessAbandonedCartsAction,
  adminReceivePurchaseOrderAction,
  adminReceiveTransferAction,
  adminReconcilePaymentAction,
  adminRestoreCustomerAction,
  adminRestoreHistoricalReviewsAction,
  adminRunAutomationRulesAction,
  adminRunFullE2EAutomationAction,
  adminRunSafeReconciliationAction,
  adminSaveWompiCredentialsAction,
  adminSetWompiLiveAuthorizationAction,
  adminSyncTransactionWithWompiApiAction,
  adminToggleStaffAccountActiveAction,
  adminUpdateAbandonedCartConfigAction,
  adminUpdateCodDeliveryAndSettlementAction,
  adminUpdateCodSettingsAction,
  adminUpdateCustomerPrivacySicAction,
  adminUpdateCustomerTierAction,
  adminUpdateLowStockThresholdAction,
  adminUpdateOrderFulfillmentAction,
  adminUpdateOrderStatusAction,
  adminUpdateProductAction,
  adminUpsertCustomerAction,
  adminUpsertCustomRoleAction,
  adminUpsertStaffAccountAction,
  adminVerifyWompiMerchantAccountAction,
  getAdminDashboardSnapshotAction,
  logoutAdminAction,
  switchAdminRoleAction,
} from "@/app/actions/commerce";
import { convertWholesaleQuoteToOrderAction } from "@/app/actions/contact";
import type { AutomationExecutionStep } from "@/lib/commerce/automation";
import type { WompiMerchantAccountInfo } from "@/lib/commerce/payments";
import {
  BUSINESS_LINE_LABELS,
  type AdminModuleId,
  type BusinessLine,
  type CodCarrierSettlementStatus,
  type CodDeliveryLifecycleStatus,
  type OrderFulfillmentLifecycleStatus,
  type RoleActionPermission,
  type SensitiveFieldPermission,
  type ShipmentStatus,
  type UserRole,
} from "@/lib/commerce/types";
import {
  AdminInventorySection,
  getInventoryStatusInfo,
  type GuidedStockActionType,
  type InventoryStatusFilter,
} from "./AdminInventorySection";
import { AdminNotificationsSection } from "./AdminNotificationsSection";
import { AdminProductsSection } from "./AdminProductsSection";
import { generateLocalQrSvgDataUri } from "@/lib/commerce/qr-svg";
import { computeBogotaMidnightCutoffMs } from "@/lib/utils";
export { computeBogotaMidnightCutoffMs };

export type AdminSection =
  | "dashboard"
  | "orders"
  | "payments"
  | "abandoned_carts"
  | "products"
  | "inventory"
  | "warehouses"
  | "purchasing"
  | "customers"
  | "reviews"
  | "shipping"
  | "returns"
  | "discounts"
  | "analytics"
  | "settings"
  | "notifications"
  | "audit";

type Snapshot = Awaited<ReturnType<typeof getAdminDashboardSnapshotAction>>;

const CLIENT_ROLE_PERMISSIONS: Record<UserRole, string[]> = {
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

function roleCan(role: UserRole, requiredPerm: string): boolean {
  const perms = CLIENT_ROLE_PERMISSIONS[role] ?? [];
  return perms.includes("*") || perms.includes(requiredPerm);
}

type PrimarySectionId =
  | "dashboard"
  | "products"
  | "inventory"
  | "orders"
  | "customers"
  | "analytics"
  | "settings"
  | "audit";

const PRIMARY_NAV_ITEMS: Array<{
  id: PrimarySectionId;
  label: string;
  description: string;
  requiredPermissions: string[];
  childSections: AdminSection[];
}> = [
  {
    id: "dashboard",
    label: "Inicio",
    description: "Resumen general, alertas y accesos directos",
    requiredPermissions: ["products:read"],
    childSections: ["dashboard"],
  },
  {
    id: "products",
    label: "Productos",
    description: "Catálogo, precios, imágenes y publicación",
    requiredPermissions: ["products:read"],
    childSections: ["products"],
  },
  {
    id: "inventory",
    label: "Inventario",
    description: "Existencias, disponibles, entradas y movimientos",
    requiredPermissions: ["inventory:read"],
    childSections: ["inventory"],
  },
  {
    id: "orders",
    label: "Pedidos",
    description: "Pedidos por atender, envíos y devoluciones",
    requiredPermissions: ["orders:read", "shipping:read", "returns:read"],
    childSections: ["orders", "shipping", "returns"],
  },
  {
    id: "customers",
    label: "Clientes",
    description: "Directorio de clientes, reseñas y carritos",
    requiredPermissions: ["customers:read"],
    childSections: ["customers", "reviews", "abandoned_carts"],
  },
  {
    id: "analytics",
    label: "Reportes",
    description: "Ventas, márgenes y rendimiento por línea",
    requiredPermissions: ["analytics:read"],
    childSections: ["analytics"],
  },
  {
    id: "settings",
    label: "Configuración",
    description: "Pagos, bodegas, proveedores, descuentos y equipo",
    requiredPermissions: [
      "settings:read",
      "warehouses:read",
      "purchasing:read",
      "discounts:read",
      "orders:write",
    ],
    childSections: ["settings", "notifications", "payments", "warehouses", "purchasing", "discounts"],
  },
  {
    id: "audit",
    label: "Auditoría 100%",
    description: "Historial de usuarios, qué eliminan, editan y cambian",
    requiredPermissions: ["products:read", "settings:read"],
    childSections: ["audit"],
  },
];

const SECTION_TITLES: Record<AdminSection, string> = {
  dashboard: "Inicio · Resumen de la tienda",
  products: "Productos · Catálogo y publicación",
  inventory: "Inventario · Existencias y movimientos",
  orders: "Pedidos · Gestión de ventas y entregas",
  shipping: "Pedidos · Envíos y guías de transportadora",
  returns: "Pedidos · Devoluciones y garantías",
  customers: "Clientes · Directorio comercial",
  reviews: "Clientes · Reseñas verificadas",
  abandoned_carts: "Clientes · Carritos por recuperar",
  analytics: "Reportes · Ventas y rentabilidad",
  settings: "Configuración · Equipo, permisos y actividad",
  notifications: "Configuración · 🔔 Notificaciones de Ventas en Celular (iPhone / Android)",
  payments: "Configuración · Pasarela Wompi y Contra Entrega",
  warehouses: "Configuración · Bodegas y traslados",
  purchasing: "Configuración · Proveedores y órdenes de compra",
  discounts: "Configuración · Códigos de descuento",
  audit: "🛡️ Auditoría 100% · Historial de Usuarios, Ediciones y Eliminaciones",
};

const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  ORDER_CONFIRMED: "Pedido Confirmado",
  PREPARING_ORDER: "Preparando en Bodega",
  PACKAGE_READY: "Paquete Empacado",
  SHIPPING_LABEL_CREATED: "Guía Generada",
  PICKED_UP_BY_CARRIER: "Recogido por Transportadora",
  IN_TRANSIT: "En Tránsito Nacional",
  SORTING_FACILITY: "Centro de Clasificación",
  OUT_FOR_DELIVERY: "En Reparto Urbano",
  DELIVERED: "Entregado",
  DELAYED: "Retrasado en Ruta",
  DELIVERY_EXCEPTION: "Novedad de Entrega",
  INCORRECT_ADDRESS: "Dirección Incorrecta",
  FAILED_DELIVERY_ATTEMPT: "Intento de Entrega Fallido",
  RETURNED_TO_SENDER: "Devuelto al Remitente",
  LOST: "Extraviado / Siniestro",
  CANCELLED: "Cancelado",
};

function cop(amount: number): string {
  return `$${Math.round(amount).toLocaleString("es-CO")} COP`;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (v: string | number) => {
    const raw = String(v ?? "");
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csvContent = [
    headers.map(escapeCell).join(","),
    ...rows.map((r) => r.map(escapeCell).join(",")),
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function EnterpriseAdminClient({
  initialSnapshot,
  initialSection = "dashboard",
}: {
  initialSnapshot: Snapshot;
  initialSection?: AdminSection;
}) {
  const router = useRouter();
  const [data, setData] = useState<Snapshot>(initialSnapshot);
  const [prevInitialSnapshot, setPrevInitialSnapshot] =
    useState<Snapshot>(initialSnapshot);
  const [referenceNowMs, setReferenceNowMs] = useState<number>(() => Date.now());
  if (initialSnapshot !== prevInitialSnapshot) {
    setPrevInitialSnapshot(initialSnapshot);
    setData(initialSnapshot);
  }
  const [section, setSection] = useState<AdminSection>(initialSection);
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [liveConnected, setLiveConnected] = useState(true);
  const [lastRealtimeEvent, setLastRealtimeEvent] = useState<string | null>(null);
  const [automationSteps, setAutomationSteps] = useState<AutomationExecutionStep[]>([]);
  const [wompiMerchantInfo, setWompiMerchantInfo] = useState<WompiMerchantAccountInfo | null>(null);
  const [wompiPubInput, setWompiPubInput] = useState(
    process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY || "pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH",
  );
  const [wompiPrvInput, setWompiPrvInput] = useState("");
  const [wompiIntegrityInput, setWompiIntegrityInput] = useState("");
  const [wompiEventsInput, setWompiEventsInput] = useState("");
  const [mpAccessTokenInput, setMpAccessTokenInput] = useState("");
  const [mpWebhookSecretInput, setMpWebhookSecretInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState<string>("ALL");
  const [transferChannelFilter, setTransferChannelFilter] = useState<
    "ALL" | "NEQUI" | "LLAVE_BREB" | "DAVIPLATA" | "BANCOLOMBIA"
  >("ALL");
  const [transferReconcileInputs, setTransferReconcileInputs] = useState<
    Record<string, { amountCop: string; bankRef: string }>
  >({});

  // Inventory adjustment form state
  const [adjVariantId, setAdjVariantId] = useState(
    initialSnapshot.inventoryLevels[0]?.variantId ?? "var-fil-001-ind",
  );
  const [adjWarehouseId, setAdjWarehouseId] = useState(
    initialSnapshot.warehouses[0]?.id ?? "wh-bog-01",
  );
  const [adjOperation, setAdjOperation] = useState<
    | "ADD_AVAILABLE"
    | "SUBTRACT_AVAILABLE"
    | "SET_AVAILABLE"
    | "MARK_DAMAGED"
    | "MOVE_TO_QC"
    | "RELEASE_FROM_QC"
    | "SET_SAFETY_STOCK"
    | "CYCLE_COUNT"
  >("ADD_AVAILABLE");
  const [adjQty, setAdjQty] = useState(10);
  const [adjReason, setAdjReason] = useState("Conteo cíclico verificado en bodega");

  // Global Business-Line View ("ALL" = General | "WATER_FILTERS" = Filtros de agua | "ECOLOGICAL_PRODUCTS" = Productos ecológicos)
  const [activeBusinessLineView, setActiveBusinessLineView] = useState<
    "ALL" | BusinessLine
  >("ALL");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [filterProductId, setFilterProductId] = useState("ALL");
  const [filterCategory, setFilterCategory] = useState("ALL");
  const [filterPaymentStatus, setFilterPaymentStatus] = useState("ALL");
  const [filterFulfillmentStatus, setFilterFulfillmentStatus] = useState("ALL");

  // New Product & Card Customizer form state
  const [prodBusinessLine, setProdBusinessLine] =
    useState<BusinessLine>("WATER_FILTERS");
  const [prodPrefix, setProdPrefix] = useState<"FIL" | "CAR" | "KIT" | "ECO">(
    "FIL",
  );
  const [prodTitle, setProdTitle] = useState("");
  const [prodSku, setProdSku] = useState("");
  const [prodCategory, setProdCategory] = useState("Sistemas de Grifo");
  const [prodPresentation, setProdPresentation] = useState(
    "Unidad Individual",
  );
  const [prodStockUnit, setProdStockUnit] = useState("unidad");
  const [prodCost, setProdCost] = useState(80000);
  const [prodPrice, setProdPrice] = useState(195000);
  const [prodComparePrice, setProdComparePrice] = useState<number>(0);
  const [prodInitialStock, setProdInitialStock] = useState(25);
  const [prodReorderPoint, setProdReorderPoint] = useState(15);
  const [prodDescription, setProdDescription] = useState("");
  const [prodImages, setProdImages] = useState<string[]>([
    "/images/products/IMG_7046.webp",
  ]);
  const [newImageUrlInput, setNewImageUrlInput] = useState("");
  const [prodCardBg, setProdCardBg] = useState("#F4F8FB");
  const [prodCardScale, setProdCardScale] = useState(1);
  const [prodCardPosX, setProdCardPosX] = useState(50);
  const [prodCardPosY, setProdCardPosY] = useState(50);
  const [prodIsCompostable, setProdIsCompostable] = useState(false);
  const [prodCertStandard, setProdCertStandard] = useState(
    "ASTM D6400 / EN 13432 · 100% Compostable",
  );
  const [prodHasPackVariant, setProdHasPackVariant] = useState(false);
  const [prodPackSku, setProdPackSku] = useState("");
  const [prodPackTitle, setProdPackTitle] = useState(
    "Caja Mayorista x 10 Paquetes",
  );
  const [prodPackUnits, setProdPackUnits] = useState(10);
  const [prodPackPrice, setProdPackPrice] = useState(168000);
  const [prodPackCost, setProdPackCost] = useState(92000);

  // Warehouse transfer form state
  const [trfSource, setTrfSource] = useState("wh-bog-01");
  const [trfDest, setTrfDest] = useState("wh-med-01");
  const [trfVariant, setTrfVariant] = useState("var-fil-001-ind");
  const [trfQty, setTrfQty] = useState(5);

  // Purchase Order form state
  const [poSupplier, setPoSupplier] = useState("sup-001");
  const [poWarehouse, setPoWarehouse] = useState("wh-bog-01");
  const [poVariant, setPoVariant] = useState("var-car-001-uni");
  const [poQty, setPoQty] = useState(50);
  const [poCost, setPoCost] = useState(28000);

  // Create Shipment form state
  const [shpOrderId, setShpOrderId] = useState(
    initialSnapshot.orders.find((o) => o.fulfillmentStatus === "unfulfilled")?.id ??
      initialSnapshot.orders[0]?.id ??
      "",
  );
  const [shpCarrier, setShpCarrier] = useState<
    "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL"
  >("COORDINADORA");
  const [shpTrackingNum, setShpTrackingNum] = useState("");
  const [shpEstDate, setShpEstDate] = useState("2026-11-15");

  // Append Tracking Event form state
  const [selectedShipmentId, setSelectedShipmentId] = useState(
    initialSnapshot.shipments[0]?.id ?? "",
  );
  const [evtStatus, setEvtStatus] = useState<ShipmentStatus>("OUT_FOR_DELIVERY");
  const [evtTitle, setEvtTitle] = useState("Unidad en reparto hacia dirección del cliente");
  const [evtDesc, setEvtDesc] = useState("Mensajero asignado en ruta local verificada.");
  const [evtCity, setEvtCity] = useState("Bogotá D.C.");

  // Discount form state
  const [discCode, setDiscCode] = useState("");
  const [discTitle, setDiscTitle] = useState("");
  const [discType, setDiscType] = useState<"PERCENTAGE" | "FIXED_AMOUNT" | "WHOLESALE">(
    "PERCENTAGE",
  );
  const [discValue, setDiscValue] = useState(15);
  const [discMinCop, setDiscMinCop] = useState(180000);

  // Warehouse CRUD form state
  const [whCode, setWhCode] = useState("");
  const [whName, setWhName] = useState("");
  const [whCity, setWhCity] = useState("Barranquilla");
  const whDept = "Atlántico";
  const [whAddr, setWhAddr] = useState("");
  const whPriority = 4;

  // Customer CRUD form state
  const [custFirst, setCustFirst] = useState("");
  const [custLast, setCustLast] = useState("");
  const [custEmail, setCustEmail] = useState("");
  const [custPhone, setCustPhone] = useState("+57 ");
  const [custDocType, setCustDocType] = useState<"CC" | "NIT" | "CE" | "Pasaporte">("CC");
  const [custDocNum, setCustDocNum] = useState("");
  const [custCompany, setCustCompany] = useState("");
  const [custCity, setCustCity] = useState("Bogotá D.C.");
  const custAddr = "";
  const [showArchivedCustomers, setShowArchivedCustomers] = useState(false);
  const [openEditProductRequestedId, setOpenEditProductRequestedId] = useState<string | null>(
    null,
  );

  // Authentic Review Import form state
  const [revProductHandle, setRevProductHandle] = useState(
    initialSnapshot.products[0]?.handle ?? "bolsas-biodegradables-compostables-fecula-maiz",
  );
  const [revVariantTitle, setRevVariantTitle] = useState("");
  const [revCustomerName, setRevCustomerName] = useState("");
  const [revCustomerEmail, setRevCustomerEmail] = useState("");
  const [revCity, setRevCity] = useState("Bogotá D.C.");
  const [revOrderNumber, setRevOrderNumber] = useState("");
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState("");
  const [revComment, setRevComment] = useState("");
  const [revPhotoUrl, setRevPhotoUrl] = useState("");

  // Staff Account CRUD form state (RBAC)
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffRole, setStaffRole] = useState<UserRole>("INVENTORY_MANAGER");
  const [staffWarehouseId, setStaffWarehouseId] = useState<string>("wh-bog-01");
  const [staffPassword, setStaffPassword] = useState("");

  // Inline Product Editor state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editVariantId, setEditVariantId] = useState<string>("");
  const [editProdTitle, setEditProdTitle] = useState("");
  const [editProdCategory, setEditProdCategory] = useState("");
  const [editProdBusinessLine, setEditProdBusinessLine] =
    useState<BusinessLine>("WATER_FILTERS");
  const [editProdDesc, setEditProdDesc] = useState("");
  const [editProdPrice, setEditProdPrice] = useState(0);
  const [editProdCost, setEditProdCost] = useState(0);
  const [editProdComparePrice, setEditProdComparePrice] = useState(0);
  const [editProdCardBg, setEditProdCardBg] = useState("#F4F8FB");
  const [editProdCardScale, setEditProdCardScale] = useState(1);

  // Supplier CRUD state
  const [supCode, setSupCode] = useState("");
  const [supCompany, setSupCompany] = useState("");
  const [supContact, setSupContact] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supPhone, setSupPhone] = useState("+57 ");
  const [supCity, setSupCity] = useState("Bogotá D.C.");
  const [supLeadDays, setSupLeadDays] = useState(10);

  // Return / RMA Creation state
  const [rmaOrderId, setRmaOrderId] = useState(
    initialSnapshot.orders[0]?.id ?? "",
  );
  const [rmaQty, setRmaQty] = useState(1);
  const [rmaReason, setRmaReason] = useState(
    "Empaque con novedad en transporte / Solicitud de cambio",
  );
  const [rmaResolution, setRmaResolution] = useState<
    "REFUND" | "PARTIAL_REFUND" | "EXCHANGE"
  >("EXCHANGE");

  // Abandoned Cart Config state
  const [abInactivityMin, setAbInactivityMin] = useState(
    initialSnapshot.abandonedCartConfig.inactivityThresholdMinutes,
  );
  const [abFirstHours, setAbFirstHours] = useState(
    initialSnapshot.abandonedCartConfig.firstReminderHours,
  );
  const [abSecondHours, setAbSecondHours] = useState(
    initialSnapshot.abandonedCartConfig.secondReminderHours,
  );
  const [abFinalHours, setAbFinalHours] = useState(
    initialSnapshot.abandonedCartConfig.finalReminderHours,
  );

  // Mobile Drawer, Dashboard Period & Cross-Section Shortcuts state
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dashboardPeriod, setDashboardPeriod] = useState<
    "ALL" | "TODAY" | "LAST_7_DAYS" | "LAST_30_DAYS"
  >("ALL");
  const [openCreateProductRequested, setOpenCreateProductRequested] =
    useState(false);
  const [inventoryExternalStatusFilter, setInventoryExternalStatusFilter] =
    useState<InventoryStatusFilter | null>(null);
  const [inventoryExternalModalTrigger, setInventoryExternalModalTrigger] =
    useState<{
      actionType: GuidedStockActionType;
      variantId?: string;
      warehouseId?: string;
    } | null>(null);
  const [ordersAttentionFilterOnly, setOrdersAttentionFilterOnly] =
    useState(false);

  // 100% Audit & History Center Filter State
  const [auditSearchQuery, setAuditSearchQuery] = useState("");
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<
    "ALL" | "DELETED" | "EDITED" | "CREATED" | "STOCK_MOVEMENTS" | "SECURITY"
  >("ALL");
  const [auditModuleFilter, setAuditModuleFilter] = useState<
    "ALL" | "PRODUCTS" | "INVENTORY" | "CUSTOMERS" | "ORDERS" | "SHIPPING" | "REVIEWS_DISCOUNTS" | "SECURITY_ADMIN"
  >("ALL");
  const [auditActorFilter, setAuditActorFilter] = useState<string>("ALL");

  // "Mis accesos", TOTP 2FA Self-Enrollment & Dynamic Custom Role Editor State
  const [showMyAccessModal, setShowMyAccessModal] = useState(false);
  const [totpSelfSetup, setTotpSelfSetup] = useState<{
    secret: string;
    otpauthUri: string;
    currentCodePreview: string;
  } | null>(null);
  const [totpSelfInput, setTotpSelfInput] = useState("");
  const [totpSelfRecoveryCodes, setTotpSelfRecoveryCodes] = useState<
    string[] | null
  >(null);

  const [staffCustomRoleId, setStaffCustomRoleId] = useState("");
  const [editingCustomRoleId, setEditingCustomRoleId] = useState<string | null>(
    null,
  );
  const [customRoleName, setCustomRoleName] = useState("");
  const [customRoleDesc, setCustomRoleDesc] = useState("");
  const [customRoleBase, setCustomRoleBase] = useState<UserRole>("VIEWER");
  const [customRoleModules, setCustomRoleModules] = useState<
    Partial<Record<AdminModuleId, RoleActionPermission[]>>
  >({});
  const [customRoleFields, setCustomRoleFields] = useState<
    SensitiveFieldPermission[]
  >([]);
  const [customRoleWarehouses, setCustomRoleWarehouses] = useState<string[]>([]);
  const [analyticsDateFrom, setAnalyticsDateFrom] = useState("");
  const [analyticsDateTo, setAnalyticsDateTo] = useState("");

  // Close mobile navigation drawer on Escape key
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  // Periodically refresh reference timestamp for period sales metrics
  useEffect(() => {
    const timer = window.setInterval(() => {
      setReferenceNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const refreshSnapshot = async () => {
    try {
      const fresh = await getAdminDashboardSnapshotAction();
      setData(fresh);
      setReferenceNowMs(Date.now());
      return fresh;
    } catch (err) {
      showToast(
        "err",
        err instanceof Error ? err.message : "Error actualizando datos.",
      );
      return null;
    }
  };

  // Lightweight non-blocking real-time event polling (never blocks browser connection pool)
  useEffect(() => {
    let active = true;
    let lastEventId: string | null = null;

    const poll = async () => {
      if (!active || document.hidden) return;
      try {
        const res = await fetch("/api/v1/events", { cache: "no-store" });
        if (!res.ok) {
          setLiveConnected(false);
          return;
        }
        setLiveConnected(true);
        const json = (await res.json()) as {
          latest?: { id: string; event: string; timestamp: string } | null;
        };
        if (json.latest && json.latest.id !== lastEventId) {
          const isFirst = lastEventId === null;
          lastEventId = json.latest.id;
          if (!isFirst) {
            setLastRealtimeEvent(
              `${json.latest.event} (${new Date(json.latest.timestamp).toLocaleTimeString("es-CO", { timeZone: "UTC" })})`,
            );
            const fresh = await getAdminDashboardSnapshotAction();
            if (active) setData(fresh);
          }
        }
      } catch {
        // Ignore network poll error
      }
    };

    void poll();
    const timer = window.setInterval(poll, 8000);
    // Entrega 3.4 Canal 3: Refresh every 25s only when the browser tab is visible
    const visibleRefreshTimer = window.setInterval(async () => {
      if (!active) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      try {
        const fresh = await getAdminDashboardSnapshotAction();
        if (active) setData(fresh);
      } catch {
        // Ignore transient network poll error
      }
    }, 25_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearInterval(visibleRefreshTimer);
    };
  }, []);

  const allPhysicalVariants = useMemo(() => {
    const list: Array<{ id: string; sku: string; label: string; isBundle: boolean }> = [];
    for (const p of data.products) {
      for (const v of p.variants) {
        const isBundle = p.bundleComponents.some((b) => b.bundleVariantId === v.id);
        list.push({
          id: v.id,
          sku: v.sku,
          label: `[${v.sku}] ${p.title} — ${v.title}`,
          isBundle,
        });
      }
    }
    return list;
  }, [data.products]);

  const filteredLevels = useMemo(() => {
    return data.inventoryLevels.filter((l) => {
      if (selectedWarehouseFilter !== "ALL" && l.warehouseId !== selectedWarehouseFilter) {
        return false;
      }
      const prod = data.products.find((p) => p.id === l.productId);
      const pLine = prod?.businessLine ?? "WATER_FILTERS";
      if (activeBusinessLineView !== "ALL" && pLine !== activeBusinessLineView) {
        return false;
      }
      if (filterProductId !== "ALL" && l.productId !== filterProductId) return false;
      if (filterCategory !== "ALL" && prod?.category !== filterCategory) return false;
      if (!searchQuery.trim()) return true;
      return l.sku.toLowerCase().includes(searchQuery.toLowerCase());
    });
  }, [
    data.inventoryLevels,
    data.products,
    selectedWarehouseFilter,
    activeBusinessLineView,
    filterProductId,
    filterCategory,
    searchQuery,
  ]);

  const activeLineMetrics = useMemo(() => {
    const byLine = data.analytics.byBusinessLine;
    if (!byLine) return null;
    return activeBusinessLineView === "WATER_FILTERS"
      ? byLine.WATER_FILTERS
      : activeBusinessLineView === "ECOLOGICAL_PRODUCTS"
        ? byLine.ECOLOGICAL_PRODUCTS
        : byLine.ALL;
  }, [data.analytics, activeBusinessLineView]);

  const availableAdminCategories = useMemo(() => {
    const prods =
      activeBusinessLineView === "ALL"
        ? data.products
        : data.products.filter(
            (p) => (p.businessLine ?? "WATER_FILTERS") === activeBusinessLineView,
          );
    return Array.from(new Set(prods.map((p) => p.category).filter(Boolean)));
  }, [data.products, activeBusinessLineView]);

  // Permissions for active session role
  const canWriteProducts = roleCan(data.session.role, "products:write");
  const canWriteInventory = roleCan(data.session.role, "inventory:write");

  const allowedPrimaryNavItems = useMemo(() => {
    return PRIMARY_NAV_ITEMS.filter((item) =>
      item.requiredPermissions.some((perm) => roleCan(data.session.role, perm)),
    );
  }, [data.session.role]);

  const activePrimaryGroup = useMemo<PrimarySectionId>(() => {
    const found = PRIMARY_NAV_ITEMS.find((item) =>
      item.childSections.includes(section),
    );
    return found?.id ?? "dashboard";
  }, [section]);

  // Orders requiring attention: ONLY confirmed orders (paid, partially_paid, full COD, or manual transfer)
  // Unconfirmed online gateway sessions (where the buyer merely opened Wompi/Mercado Pago without paying)
  // are never counted as completed purchases or actionable orders until payment is confirmed.
  const [showUncompletedGatewayAttempts, setShowUncompletedGatewayAttempts] = useState(false);

  // Entrega 2: Classify as test order ONLY when formed exclusively by TEST-MP-1500 with explicit test evidence.
  // Never hide or filter orders <= $5.000 COP, mixed orders, or sequential order numbers!
  const isRetiredTestOrder = (o: Snapshot["orders"][number]) =>
    Boolean(o.isTestOrder);

  const isUncompletedGatewayAttempt = (o: Snapshot["orders"][number]) =>
    (o.paymentProvider === "WOMPI" || o.paymentProvider === "MERCADO_PAGO") &&
    o.paymentStatus === "pending";

  const confirmedAndTransferOrders = useMemo(() => {
    return data.orders.filter(
      (o) =>
        o.status !== "cancelled" &&
        !isRetiredTestOrder(o) &&
        !isUncompletedGatewayAttempt(o),
    );
  }, [data.orders]);

  const uncompletedGatewayAttempts = useMemo(() => {
    return data.orders.filter(
      (o) => !isRetiredTestOrder(o) && isUncompletedGatewayAttempt(o),
    );
  }, [data.orders]);

  const ordersRequiringAttention = useMemo(() => {
    return data.orders.filter((o) => {
      if (o.status === "cancelled" || isRetiredTestOrder(o) || isUncompletedGatewayAttempt(o))
        return false;
      const isFullCod =
        o.paymentProvider === "CASH_ON_DELIVERY" &&
        o.codControl?.codPaymentMode !== "COD_SHIPPING_PREPAID";
      const needsCodConfirm =
        isFullCod && o.codControl?.confirmationStatus === "AWAITING_CONFIRMATION";
      const needsShipment =
        (o.paymentStatus === "paid" ||
          o.paymentStatus === "partially_paid" ||
          isFullCod) &&
        o.fulfillmentStatus !== "fulfilled" &&
        o.fulfillmentLifecycleStatus !== "DELIVERED" &&
        o.fulfillmentLifecycleStatus !== "SHIPPED";
      const isManualTransferPending =
        o.paymentProvider === "MANUAL_TRANSFER" &&
        (o.paymentStatus === "pending" || o.paymentStatus === "on_hold");
      return needsCodConfirm || needsShipment || isManualTransferPending;
    });
  }, [data.orders]);

  // Product-level inventory summary for Inicio
  const productInventoryOverview = useMemo(() => {
    return data.products.map((p) => {
      const levels = data.inventoryLevels.filter((l) => l.productId === p.id);
      const existencias = levels.reduce((s, l) => s + l.onHand, 0);
      const disponibles = levels.reduce((s, l) => s + l.available, 0);
      const reservadas = levels.reduce((s, l) => s + l.committed + l.reserved, 0);
      const stockMinimo = levels[0]?.reorderPoint ?? 15;
      const statusInfo = getInventoryStatusInfo(disponibles, stockMinimo);
      return {
        product: p,
        existencias,
        disponibles,
        reservadas,
        stockMinimo,
        statusInfo,
      };
    });
  }, [data.products, data.inventoryLevels]);

  const lowStockProductsList = useMemo(
    () =>
      productInventoryOverview.filter((item) => item.statusInfo.code === "LOW_STOCK"),
    [productInventoryOverview],
  );

  const unavailableOrOutOfStockList = useMemo(
    () =>
      productInventoryOverview.filter(
        (item) =>
          item.statusInfo.code === "OUT_OF_STOCK" || item.product.status !== "ACTIVE",
      ),
    [productInventoryOverview],
  );

  // Period sales calculation for Inicio using America/Bogota midnight (00:00:00-05:00) cuts
  const periodMetrics = useMemo(() => {
    const cutoffMs = computeBogotaMidnightCutoffMs(dashboardPeriod, referenceNowMs);

    const periodLabel =
      dashboardPeriod === "TODAY"
        ? "Hoy (desde 00:00 hora Colombia)"
        : dashboardPeriod === "LAST_7_DAYS"
          ? "Últimos 7 días (corte medianoche Bogotá)"
          : dashboardPeriod === "LAST_30_DAYS"
            ? "Últimos 30 días (corte medianoche Bogotá)"
            : "Todo el historial";

    const periodOrders = confirmedAndTransferOrders.filter((o) => {
      if (cutoffMs === 0) return true;
      return new Date(o.createdAt).getTime() >= cutoffMs;
    });

    const paidPeriodOrders = periodOrders.filter(
      (o) => o.paymentStatus === "paid" || o.paymentStatus === "partially_paid",
    );
    const salesCop = paidPeriodOrders.reduce(
      (sum, o) => sum + Math.max(0, o.total - o.shippingCost),
      0,
    );
    const unitsSold = paidPeriodOrders.reduce(
      (sum, o) => sum + o.items.reduce((s, i) => s + i.quantity, 0),
      0,
    );

    return {
      periodLabel,
      paidOrdersCount: paidPeriodOrders.length,
      totalOrdersCount: periodOrders.length,
      salesCop,
      unitsSold,
    };
  }, [confirmedAndTransferOrders, dashboardPeriod, referenceNowMs]);

  const handleShortcutCreateProduct = () => {
    setOpenCreateProductRequested(true);
    setSection("products");
    setMobileNavOpen(false);
  };

  const handleShortcutRegisterEntry = (variantId?: string, warehouseId?: string) => {
    setInventoryExternalModalTrigger({
      actionType: "ENTRY",
      variantId,
      warehouseId,
    });
    setSection("inventory");
    setMobileNavOpen(false);
  };

  const handleShortcutViewOrders = (attentionOnly = false) => {
    setOrdersAttentionFilterOnly(attentionOnly);
    setSection("orders");
    setMobileNavOpen(false);
  };

  return (
    <div data-admin-view="true" className="min-h-dvh w-full max-w-full overflow-x-hidden bg-[#F8FAFC] text-[#0F172A]">
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-[90] max-w-md rounded-xl border px-4 py-3 text-xs font-semibold shadow-xl ${
            toast.type === "ok"
              ? "border-emerald-600 bg-emerald-950 text-emerald-100"
              : "border-red-600 bg-red-950 text-red-100"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Barra Superior Móvil Fija con Menú Hamburguesa Único (< 1024px) */}
      <div className="fixed inset-x-0 top-0 z-40 border-b border-slate-800 bg-[#0F172A] text-white shadow-md lg:hidden">
        <div className="flex w-full items-center justify-between gap-2 px-3.5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-controls="admin-mobile-drawer"
              aria-label="Abrir menú de administración"
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs font-bold text-white transition-colors hover:bg-slate-800"
            >
              <span className="text-base leading-none">☰</span>
              <span>Menú</span>
            </button>
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#E2A856]">
                SAMBA PET ADMIN
              </p>
              <p className="truncate text-xs font-bold text-white">
                {SECTION_TITLES[section] ?? "Administración"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/"
              className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/90 px-3 text-xs font-bold text-white transition-colors hover:bg-slate-700"
            >
              <span>←</span>
              <span>Volver a la tienda</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Cajón de Navegación Móvil Accesible (Menú Hamburguesa 100% Funcional) */}
      {mobileNavOpen && (
        <div
          id="admin-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación administrativa"
          className="fixed inset-0 z-[95] flex lg:hidden"
        >
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 flex h-full w-80 max-w-[86vw] flex-col overflow-y-auto bg-[#0F172A] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 p-4">
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#E2A856]">
                  SAMBA PET · PANEL ADMINISTRATIVO
                </p>
                <p className="truncate text-sm font-bold text-white">{data.session.name}</p>
                <p className="text-[11px] text-slate-400">Rol: {data.session.role}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Cerrar menú"
                className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-200 hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            <div className="border-b border-slate-800 px-3 py-2.5">
              <Link
                href="/"
                onClick={() => setMobileNavOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-500/25"
              >
                <span>←</span>
                <span>Volver a la tienda</span>
              </Link>
            </div>

            <nav aria-label="Menú móvil" className="flex-1 p-3">
              <ul className="space-y-1.5">
                {allowedPrimaryNavItems.map((item) => {
                  const active = activePrimaryGroup === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSection(item.id);
                          setMobileNavOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left transition-colors ${
                          active
                            ? "bg-[#192B46] text-white shadow-sm"
                            : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                        }`}
                      >
                        <div>
                          <span className="block text-xs font-bold">{item.label}</span>
                          <span
                            className={`block text-[11px] ${
                              active ? "text-emerald-100" : "text-slate-400"
                            }`}
                          >
                            {item.description}
                          </span>
                        </div>
                        {item.id === "orders" && ordersRequiringAttention.length > 0 && (
                          <span className="ml-2 rounded-full bg-amber-400 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-950">
                            {ordersRequiringAttention.length}
                          </span>
                        )}
                        {item.id === "inventory" && lowStockProductsList.length > 0 && (
                          <span className="ml-2 rounded-full bg-amber-500/30 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                            {lowStockProductsList.length} bajo
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="border-t border-slate-800 p-4 text-xs">
              <button
                type="button"
                onClick={() =>
                  startTransition(async () => {
                    await logoutAdminAction();
                    router.refresh();
                  })
                }
                className="w-full rounded-xl bg-red-500/20 py-2.5 text-center text-xs font-bold text-red-300 hover:bg-red-500/30"
              >
                🔒 Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex min-h-dvh flex-col pt-16 lg:flex-row lg:pl-72 lg:pt-0">
        {/* Sidebar Administrativo de Escritorio Fijo al Viewport (Nunca se corta ni queda vacío al hacer scroll) */}
        <aside className="hidden w-72 shrink-0 border-r border-slate-800 bg-[#0F172A] text-white lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
          <div className="border-b border-slate-800 p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#E2A856]">
                  SAMBA PET · PANEL COMERCIAL
                </p>
                <h1 className="mt-0.5 text-base font-bold tracking-tight text-white">
                  Administración Samba Pet
                </h1>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                  liveConnected
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-amber-500/20 text-amber-300"
                }`}
              >
                <span className="size-1.5 rounded-full bg-current" />
                {liveConnected ? "Conectado" : "Sincronizando"}
              </span>
            </div>

            <Link
              href="/"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-500/25"
            >
              <span>←</span>
              <span>Volver a la tienda</span>
            </Link>

            <div className="mt-3 rounded-xl bg-slate-900/90 p-3 text-[11px] text-slate-300">
              <div className="font-semibold text-white">{data.session.name}</div>
              <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400">
                <span>Rol: {data.session.role}</span>
                <span>Moneda: COP</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  startTransition(async () => {
                    await logoutAdminAction();
                    router.refresh();
                  })
                }
                className="mt-2.5 w-full rounded-lg bg-red-500/20 py-1.5 text-center text-[11px] font-semibold text-red-300 transition-colors hover:bg-red-500/30"
              >
                🔒 Cerrar sesión
              </button>
            </div>
          </div>

          <nav aria-label="Menú Administrativo" className="flex-1 p-3">
            <ul className="space-y-1">
              {allowedPrimaryNavItems.map((item) => {
                const active = activePrimaryGroup === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSection(item.id)}
                      className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left transition-colors ${
                        active
                          ? "bg-[#192B46] text-white shadow-sm"
                          : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                      }`}
                    >
                      <div>
                        <span className="block text-xs font-bold">{item.label}</span>
                        <span
                          className={`mt-0.5 block text-[11px] ${
                            active ? "text-emerald-100" : "text-slate-400"
                          }`}
                        >
                          {item.description}
                        </span>
                      </div>
                      {item.id === "products" && (
                        <span className="ml-2 rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-200">
                          {data.products.length}
                        </span>
                      )}
                      {item.id === "orders" && (
                        <span
                          className={`ml-2 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                            ordersRequiringAttention.length > 0
                              ? "bg-amber-400 text-slate-950"
                              : "bg-slate-800 text-slate-200"
                          }`}
                        >
                          {ordersRequiringAttention.length > 0
                            ? `${ordersRequiringAttention.length} por atender`
                            : confirmedAndTransferOrders.length}
                        </span>
                      )}
                      {item.id === "inventory" && lowStockProductsList.length > 0 && (
                        <span className="ml-2 rounded-full bg-amber-500/25 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          {lowStockProductsList.length} bajo
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="border-t border-slate-800 p-4 text-[11px] text-slate-400">
            <p className="font-semibold text-slate-200">Tienda Pública</p>
            <div className="mt-2 flex flex-col gap-1.5">
              <Link href="/products" className="hover:text-white">
                ↗ Ver catálogo público (/products)
              </Link>
              <Link href="/checkout" className="hover:text-white">
                ↗ Ver pantalla de pago (/checkout)
              </Link>
              <Link href="/rastrear" className="hover:text-white">
                ↗ Rastreo de pedidos (/rastrear)
              </Link>
            </div>
          </div>
        </aside>

        {/* Área Principal de Trabajo (min-w-0 evita desbordamiento horizontal en móvil 320px–430px) */}
        <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {/* Barra superior de sección y acciones rápidas */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-[11px] font-bold text-[#B94417]">
                  SAMBA PET S.A.S. · COLOMBIA (COP)
                </span>
                {lastRealtimeEvent && (
                  <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-700">
                    Actualizado en vivo: {lastRealtimeEvent}
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">
                {SECTION_TITLES[section]}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-900 px-3.5 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-slate-800"
              >
                <span>←</span>
                <span>Volver a la tienda</span>
              </Link>
              {section !== "dashboard" && (
                <>
                  {canWriteProducts && (
                    <button
                      type="button"
                      onClick={handleShortcutCreateProduct}
                      className="rounded-xl bg-[#192B46] px-3.5 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-[#111E33]"
                    >
                      + Crear producto
                    </button>
                  )}
                  {canWriteInventory && (
                    <button
                      type="button"
                      onClick={() => handleShortcutRegisterEntry()}
                      className="rounded-xl border border-emerald-700/35 bg-[#FFF8F0] px-3.5 py-2 text-xs font-bold text-[#192B46] transition-colors hover:bg-[#D1FAE5]"
                    >
                      + Registrar entrada
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => setSection("notifications")}
                className="rounded-xl border border-[#B94417]/40 bg-[#FFF8F0] px-3 py-2 text-xs font-bold text-[#192B46] hover:bg-amber-100"
              >
                🔔 Notificaciones
              </button>
              <button
                type="button"
                onClick={() => setShowMyAccessModal((prev) => !prev)}
                className="rounded-xl border border-emerald-700/35 bg-[#FFF8F0] px-3 py-2 text-xs font-bold text-[#192B46] hover:bg-[#D1FAE5]"
              >
                🔑 Mis accesos y 2FA ({data.session.role})
              </button>
              <button
                type="button"
                onClick={() =>
                  startTransition(async () => {
                    try {
                      const rep = await adminRunSafeReconciliationAction();
                      await refreshSnapshot();
                      showToast(
                        "ok",
                        `Sincronización Wompi (${rep.wompi.syncedCount}) / MP (${rep.mercadoPago.syncedCount}) completada.`,
                      );
                    } catch (e) {
                      showToast("err", e instanceof Error ? e.message : "Error sincronizando");
                    }
                  })
                }
                disabled={isPending}
                className="rounded-xl bg-[#192B46] px-3 py-2 text-xs font-bold text-white hover:bg-[#111E33]"
              >
                {isPending ? "Sincronizando..." : "↻ Sincronizar Wompi / MP"}
              </button>
              <button
                type="button"
                onClick={() =>
                  startTransition(async () => {
                    await refreshSnapshot();
                    showToast("ok", "Información sincronizada con la base de datos.");
                  })
                }
                disabled={isPending}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {isPending ? "Actualizando..." : "↻ Actualizar"}
              </button>
            </div>
          </div>

          {/* Panel Desplegable "Mis accesos" + Configuración Personal TOTP 2FA */}
          {showMyAccessModal && (
            <div className="mb-6 rounded-2xl border-2 border-[#192B46]/30 bg-white p-5 shadow-md">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#192B46]">
                    🔑 MIS ACCESOS EFECTIVOS · RBAC + 2FA TOTP
                  </span>
                  <h3 className="mt-1 text-base font-extrabold text-slate-900">
                    {data.session.name} ({data.session.email})
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Puesto activo: <strong>{data.effectiveAccess?.roleName ?? data.session.role}</strong> — {data.effectiveAccess?.roleDescription}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMyAccessModal(false)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  ✕ Cerrar Mis accesos
                </button>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                  <p className="font-bold text-slate-800">🏢 Alcance de Bodegas</p>
                  <p className="mt-1 text-slate-600">
                    {(data.effectiveAccess?.allowedWarehouseIds?.length ?? 0) === 0
                      ? "✓ Todas las bodegas autorizadas (Nacional)"
                      : `Bodegas asignadas: ${data.effectiveAccess?.allowedWarehouseIds.join(", ")}`}
                  </p>
                  <p className="mt-3 font-bold text-slate-800">🔒 Campos Sensibles Autorizados</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {(data.effectiveAccess?.sensitiveFields?.length ?? 0) === 0 ? (
                      <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        Sin acceso a costos ni PII
                      </span>
                    ) : (
                      (data.effectiveAccess?.sensitiveFields ?? []).map((f) => (
                        <span
                          key={f}
                          className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900"
                        >
                          {f}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                  <p className="font-bold text-slate-800">🗂️ Vistas y Acciones Habilitadas</p>
                  <div className="mt-1.5 max-h-36 space-y-1 overflow-y-auto">
                    {Object.entries(data.effectiveAccess?.modulePermissions ?? {}).map(
                      ([mod, acts]) => (
                        <div key={mod} className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-slate-800">
                            {mod}
                          </span>
                          <span className="text-[10px] text-slate-600">
                            {(acts ?? []).join(", ")}
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-700/25 bg-[#FFF8F0]/60 p-3.5 text-xs">
                  <p className="font-bold text-emerald-950">
                    🔐 Verificación en 2 Pasos (TOTP RFC 6238)
                  </p>
                  <p className="mt-1 text-[11px] text-emerald-900">
                    Estado:{" "}
                    <strong>
                      {data.session.totpConfirmed
                        ? "✓ Autenticador TOTP Activo"
                        : "⚠️ Pendiente de vincular autenticador"}
                    </strong>
                  </p>
                  {!totpSelfSetup && !totpSelfRecoveryCodes && (
                    <div className="mt-2.5 space-y-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={async () => {
                          try {
                            const prep = await adminPrepareOrConfirmTotpEnrollmentAction({
                              mode: "PREPARE",
                            });
                            if (prep.mode === "PREPARE") {
                              setTotpSelfSetup({
                                secret: prep.secret,
                                otpauthUri: prep.otpauthUri,
                                currentCodePreview: prep.currentCodePreview,
                              });
                              setTotpSelfInput(prep.currentCodePreview);
                            }
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error TOTP");
                          }
                        }}
                        className="w-full rounded-lg bg-[#192B46] px-3 py-2 text-xs font-bold text-white hover:bg-[#111E33]"
                      >
                        📲 Configurar / Rotar Autenticador TOTP y Códigos
                      </button>
                      {data.session.totpConfirmed && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={async () => {
                            try {
                              await adminPrepareOrConfirmTotpEnrollmentAction({
                                mode: "RESET",
                              });
                              setTotpSelfSetup(null);
                              setTotpSelfRecoveryCodes(null);
                              await refreshSnapshot();
                              showToast(
                                "ok",
                                "Autenticador TOTP reiniciado. Puedes seguir ingresando con tu PIN de Seguridad o vincular un nuevo QR.",
                              );
                            } catch (e) {
                              showToast("err", e instanceof Error ? e.message : "Error reiniciando TOTP");
                            }
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          🔄 Reiniciar Authenticator (Mantener acceso por PIN)
                        </button>
                      )}
                    </div>
                  )}
                  {totpSelfSetup && !totpSelfRecoveryCodes && (
                    <div className="mt-2.5 space-y-2.5">
                      <div className="flex items-start gap-3">
                        <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={generateLocalQrSvgDataUri(totpSelfSetup.otpauthUri)}
                            alt="QR Local Zero-Trust Microsoft Authenticator"
                            width={104}
                            height={104}
                            className="size-24 rounded"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="text-[11px] font-bold text-emerald-950">
                            Compatible con Microsoft Authenticator y Google Authenticator
                          </p>
                          <a
                            href={totpSelfSetup.otpauthUri}
                            className="inline-block rounded-lg bg-[#192B46] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#111E33]"
                          >
                            📲 Abrir en App del Celular
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(totpSelfSetup.secret);
                              showToast("ok", "Clave Base32 copiada para Microsoft Authenticator.");
                            }}
                            className="ml-1.5 inline-block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            📋 Copiar Clave
                          </button>
                        </div>
                      </div>
                      <p className="font-mono text-[11px] font-bold text-slate-900">
                        Clave Base32: <span className="select-all rounded bg-white px-1.5 py-0.5">{totpSelfSetup.secret}</span>
                      </p>
                      <p className="text-[10px] text-slate-600">
                        Código actual: <strong className="font-mono">{totpSelfSetup.currentCodePreview}</strong>
                      </p>
                      <div className="flex gap-1.5">
                        <input
                          value={totpSelfInput}
                          onChange={(e) => setTotpSelfInput(e.target.value)}
                          maxLength={6}
                          placeholder="6 dígitos"
                          className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            startTransition(async () => {
                              try {
                                const conf = await adminPrepareOrConfirmTotpEnrollmentAction({
                                  mode: "CONFIRM",
                                  proposedSecret: totpSelfSetup.secret,
                                  providedTotpCode: totpSelfInput,
                                });
                                if (conf.mode === "CONFIRM") {
                                  setTotpSelfRecoveryCodes(conf.recoveryCodesPlainOneTime);
                                  setTotpSelfSetup(null);
                                  await refreshSnapshot();
                                  showToast("ok", "Autenticador TOTP confirmado y 8 códigos de recuperación generados.");
                                }
                              } catch (e) {
                                showToast("err", e instanceof Error ? e.message : "Código inválido");
                              }
                            })
                          }
                          className="rounded-lg bg-[#192B46] px-3 py-1 text-xs font-bold text-white hover:bg-[#111E33]"
                        >
                          Confirmar
                        </button>
                      </div>
                    </div>
                  )}
                  {totpSelfRecoveryCodes && (
                    <div className="mt-2 space-y-1.5">
                      <p className="text-[11px] font-bold text-emerald-950">
                        Guarda tus 8 códigos de recuperación de un solo uso:
                      </p>
                      <div className="grid grid-cols-2 gap-1 rounded bg-white p-2 font-mono text-[10px] font-bold text-slate-900">
                        {totpSelfRecoveryCodes.map((c) => (
                          <span key={c} className="select-all">
                            {c}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Sub-pestañas contextuales deslizables cuando el usuario está dentro de Pedidos, Clientes o Configuración */}
          {activePrimaryGroup === "orders" && (
            <div className="no-scrollbar mb-5 flex snap-x snap-mandatory items-center gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs sm:mb-6 sm:p-3">
              <span className="shrink-0 px-1.5 text-xs font-bold text-slate-500">Pedidos:</span>
              {[
                { id: "orders" as const, label: `📋 Pedidos (${confirmedAndTransferOrders.length})` },
                { id: "shipping" as const, label: `🚚 Envíos y guías (${data.shipments.length})` },
                { id: "returns" as const, label: `↩ Devoluciones (${data.returns.length})` },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSection(sub.id)}
                  className={`shrink-0 snap-start rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                    section === sub.id
                      ? "bg-[#192B46] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          {activePrimaryGroup === "customers" && (
            <div className="no-scrollbar mb-5 flex snap-x snap-mandatory items-center gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs sm:mb-6 sm:p-3">
              <span className="shrink-0 px-1.5 text-xs font-bold text-slate-500">Clientes:</span>
              {[
                { id: "customers" as const, label: `👥 Clientes (${data.customers.length})` },
                { id: "reviews" as const, label: `★ Reseñas (${(data.reviews ?? []).length})` },
                {
                  id: "abandoned_carts" as const,
                  label: `🛒 Carritos (${data.abandonedCarts.length})`,
                },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSection(sub.id)}
                  className={`shrink-0 snap-start rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                    section === sub.id
                      ? "bg-[#192B46] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          {activePrimaryGroup === "settings" && (
            <div className="no-scrollbar mb-5 flex snap-x snap-mandatory items-center gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs sm:mb-6 sm:p-3">
              <span className="shrink-0 px-1.5 text-xs font-bold text-slate-500">Ajustes:</span>
              {[
                { id: "notifications" as const, label: "🔔 Notificaciones" },
                { id: "settings" as const, label: "🔐 Equipo y permisos" },
                { id: "audit" as const, label: `🛡️ Auditoría 100% (${data.auditLogs.length})` },
                { id: "payments" as const, label: "💳 Pagos Wompi y COD" },
                { id: "warehouses" as const, label: `🏢 Bodegas (${data.warehouses.length})` },
                {
                  id: "purchasing" as const,
                  label: `📦 Proveedores (${data.suppliers.length})`,
                },
                { id: "discounts" as const, label: `🏷️ Descuentos (${data.discounts.length})` },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSection(sub.id)}
                  className={`shrink-0 snap-start rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                    section === sub.id
                      ? "bg-[#192B46] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          {/* ================================================================
              SELECTOR GLOBAL DE LÍNEA DE NEGOCIO (EN SECCIÓN REPORTES)
             ================================================================ */}
          {section === "analytics" && (
          <div className="mb-6 rounded-2xl border border-emerald-800/20 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Vista de Línea de Negocio:
                </span>
                {(
                  [
                    { id: "ALL", label: "📊 General (Consolidado)" },
                    { id: "WATER_FILTERS", label: "💧 Filtros de agua" },
                    { id: "ECOLOGICAL_PRODUCTS", label: "🌱 Desechables ecológicos" },
                  ] as const
                ).map((tab) => {
                  const active = activeBusinessLineView === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveBusinessLineView(tab.id);
                        setFilterProductId("ALL");
                        setFilterCategory("ALL");
                      }}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                        active
                          ? "bg-[#192B46] text-white shadow-xs"
                          : "border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const m = activeLineMetrics;
                    if (!m) return;
                    downloadCsv(
                      `reporte-ventas-${activeBusinessLineView.toLowerCase()}.csv`,
                      [
                        "Vista Linea",
                        "SKU",
                        "Producto",
                        "Categoria",
                        "Unidades Vendidas",
                        "Ventas Brutas COP",
                        "Ventas Netas (Sin Envio) COP",
                        "Costo (COGS) COP",
                        "Utilidad Bruta COP",
                        "Margen Bruto %",
                      ],
                      m.bestSellingProducts.map((row) => [
                        activeBusinessLineView === "ALL"
                          ? "General"
                          : BUSINESS_LINE_LABELS[row.businessLine],
                        row.sku,
                        row.title,
                        row.category,
                        row.unitsSold,
                        row.grossSalesCop,
                        row.netSalesCop,
                        row.costIncomplete ? "COSTO_INCOMPLETO" : row.costCop,
                        row.costIncomplete ? "COSTO_INCOMPLETO" : row.profitCop,
                        row.costIncomplete ? "N/A" : `${row.marginPercent}%`,
                      ]),
                    );
                  }}
                  className="rounded-lg border border-emerald-700/35 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  ↓ Exportar Ventas CSV ({activeBusinessLineView === "ALL" ? "General" : BUSINESS_LINE_LABELS[activeBusinessLineView]})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `reporte-inventario-${activeBusinessLineView.toLowerCase()}.csv`,
                      [
                        "SKU",
                        "Producto",
                        "Linea de Negocio",
                        "Categoria",
                        "Bodega",
                        "Stock En Mano",
                        "Stock Disponible",
                        "Comprometido/Reservado",
                        "Umbral Stock Bajo",
                        "Costo Unitario (WAC) COP",
                        "Valor Total al Costo COP",
                      ],
                      filteredLevels.map((l) => {
                        const p = data.products.find((pr) => pr.id === l.productId);
                        const wh = data.warehouses.find((w) => w.id === l.warehouseId);
                        const bLine = p?.businessLine ?? "WATER_FILTERS";
                        return [
                          l.sku,
                          p?.title ?? l.sku,
                          BUSINESS_LINE_LABELS[bLine],
                          p?.category ?? "General",
                          wh?.code ?? l.warehouseId,
                          l.onHand,
                          l.available,
                          l.committed + l.reserved,
                          l.reorderPoint,
                          l.unitCost,
                          l.onHand * l.unitCost,
                        ];
                      }),
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ↓ Exportar Inventario CSV
                </button>
              </div>
            </div>

            {/* Filtros Globales: Rango de Fechas, Producto, Categoría, Estado de Pago y Estado Logístico */}
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500">
                  Fecha Desde
                </label>
                <input
                  type="date"
                  value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500">
                  Fecha Hasta
                </label>
                <input
                  type="date"
                  value={filterDateTo}
                  onChange={(e) => setFilterDateTo(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500">
                  Categoría
                </label>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                >
                  <option value="ALL">Todas las Categorías</option>
                  {availableAdminCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500">
                  Producto
                </label>
                <select
                  value={filterProductId}
                  onChange={(e) => setFilterProductId(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                >
                  <option value="ALL">Todos los Productos</option>
                  {data.products
                    .filter(
                      (p) =>
                        activeBusinessLineView === "ALL" ||
                        (p.businessLine ?? "WATER_FILTERS") === activeBusinessLineView,
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        [{p.reference}] {p.title}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500">
                  Estado de Pago
                </label>
                <select
                  value={filterPaymentStatus}
                  onChange={(e) => setFilterPaymentStatus(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                >
                  <option value="ALL">Todos</option>
                  <option value="paid">Pagado / Aprobado</option>
                  <option value="pending">Pendiente</option>
                  <option value="partially_refunded">Reembolso Parcial</option>
                  <option value="refunded">Reembolsado</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500">
                  Estado de Entrega
                </label>
                <select
                  value={filterFulfillmentStatus}
                  onChange={(e) => setFilterFulfillmentStatus(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                >
                  <option value="ALL">Todos</option>
                  <option value="UNFULFILLED">No Preparado</option>
                  <option value="PROCESSING">En Alistamiento</option>
                  <option value="PACKED">Empacado</option>
                  <option value="SHIPPED">Despachado</option>
                  <option value="DELIVERED">Entregado</option>
                </select>
              </div>
            </div>

            {/* Panel Financiero de la Vista Seleccionada (General / Filtros de Agua / Productos Ecológicos) */}
            {activeLineMetrics && (
              <div className="mt-3.5 space-y-3 border-t border-slate-100 pt-3.5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Ventas Netas de Productos
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-slate-900">
                      {cop(activeLineMetrics.netProductSalesCop)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Brutas: {cop(activeLineMetrics.paidProductSalesCop)} · Desc: -
                      {cop(activeLineMetrics.allocatedDiscountsCop)} · Reemb: -
                      {cop(activeLineMetrics.approvedRefundsCop)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Costo de Ventas (COGS)
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-slate-800">
                      {cop(activeLineMetrics.cogsCop)}
                    </p>
                    {activeLineMetrics.hasIncompleteCosts ? (
                      <p className="text-[10px] font-bold text-amber-700">
                        ⚠️ Costo incompleto en: {activeLineMetrics.incompleteCostSkus.join(", ")}
                      </p>
                    ) : (
                      <p className="text-[10px] text-emerald-700">
                        ✓ Costos completos (Promedio Ponderado)
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-emerald-600/25 bg-emerald-50/50 p-3">
                    <span className="text-[11px] font-semibold text-emerald-900">
                      Utilidad Bruta y Margen
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-[#192B46]">
                      {activeLineMetrics.hasIncompleteCosts
                        ? `${cop(activeLineMetrics.grossProfitCop)} *`
                        : cop(activeLineMetrics.grossProfitCop)}
                    </p>
                    <p className="text-[10px] font-semibold text-emerald-800">
                      Margen Bruto: {activeLineMetrics.grossMarginPercent}%
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Comisiones, Envío y Contribución
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-slate-900">
                      {cop(activeLineMetrics.estimatedContributionCop)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Pasarela: -{cop(activeLineMetrics.allocatedPaymentFeesCop)} · Envío Comercio: -
                      {cop(activeLineMetrics.merchantFundedShippingCostCop)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Pedidos Pagados, Unidades y Packs
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-slate-900">
                      {activeLineMetrics.paidOrdersCount} pedidos · {activeLineMetrics.unitsSold} uds
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Indiv: {activeLineMetrics.individualUnitsSold} · Packs: {activeLineMetrics.packsSold} · Base física: {activeLineMetrics.physicalBaseUnitsDeducted} · Mixtos: {activeLineMetrics.mixedOrdersCount}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Valor Inventario al Costo
                    </span>
                    <p className="mt-1 font-mono text-base font-bold text-slate-900">
                      {cop(activeLineMetrics.inventoryValueAtCostCop)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      En mano: {activeLineMetrics.currentOnHandUnits} · Disp:{" "}
                      {activeLineMetrics.availableUnits} · Bajo: {activeLineMetrics.lowStockCount} ·
                      Agotado: {activeLineMetrics.outOfStockCount}
                    </p>
                  </div>
                </div>

                {/* Bloque de Saldos Contra Entrega (COD), Recaudos Confirmados, Liquidaciones de Transportadora y Ventas por Categoría */}
                <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                    <span className="text-[11px] font-semibold text-amber-900">
                      Saldo Contra Entrega por Recaudar
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-amber-900">
                      {cop(activeLineMetrics.codMetrics?.codPendingCollectionCop ?? 0)}
                    </p>
                    <p className="text-[10px] text-amber-800">
                      Pedidos COD activos en esta vista: {activeLineMetrics.codMetrics?.codOrdersCount ?? 0}
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-[#FFF8F0] p-3">
                    <span className="text-[11px] font-semibold text-[#192B46]">
                      Recaudos Contra Entrega Confirmados
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#192B46]">
                      {cop(activeLineMetrics.codMetrics?.codConfirmedCollectionsCop ?? 0)}
                    </p>
                    <p className="text-[10px] text-emerald-800">
                      Efectivo recibido por transportadora en entrega
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Liquidación Transportadora Pendiente
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                      {cop(activeLineMetrics.codMetrics?.codPendingCarrierSettlementCop ?? 0)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Recaudado por Coordinadora pendiente de giro
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                    <span className="text-[11px] font-semibold text-emerald-900">
                      Liquidaciones Recibidas en Banco
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#192B46]">
                      {cop(activeLineMetrics.codMetrics?.codSettledToMerchantCop ?? 0)}
                    </p>
                    <p className="text-[10px] text-emerald-800">
                      Conciliado en cuenta bancaria de SAMBA PET S.A.S.
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  <strong>Nota Metodológica (Pedidos Mixtos y Costeo):</strong> Cada pedido se contabiliza una sola vez en la vista <strong>General</strong>. Un pedido que combina productos de <em>Filtros de agua</em> y <em>Productos ecológicos</em> aparece en ambas vistas filtradas atribuyendo exactamente los ingresos, cantidades, costos (Costo Promedio Ponderado), descuentos prorrateados y reembolsos de los artículos de su propia línea.
                </p>
              </div>
            )}
          </div>
          )}

          {/* ================================================================
              1. INICIO — RESUMEN ACCIONABLE DE LA TIENDA Y EL INVENTARIO
             ================================================================ */}
          {section === "dashboard" && (
            <div className="space-y-6">
              {/* Bloque Principal de Bienvenida, Atajos Rápidos y Selector de Período */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF8F0] px-3 py-1 text-xs font-bold text-[#B94417]">
                      🐾 Resumen Operativo Samba Pet
                    </span>
                    <h3 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
                      Estado actual de tu tienda e inventario
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      Revisa de un vistazo tus ventas, qué pedidos necesitan atención, qué productos se están agotando y los últimos cambios en tu inventario.
                    </p>
                  </div>

                  {/* Atajos Prominentes Requeridos: "Crear producto", "Registrar entrada", "Ver pedidos" */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    {canWriteProducts && (
                      <button
                        type="button"
                        onClick={handleShortcutCreateProduct}
                        className="rounded-xl bg-[#192B46] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#111E33]"
                      >
                        + Crear producto
                      </button>
                    )}
                    {canWriteInventory && (
                      <button
                        type="button"
                        onClick={() => handleShortcutRegisterEntry()}
                        className="rounded-xl border border-emerald-700/35 bg-[#FFF8F0] px-4 py-2.5 text-xs font-bold text-[#192B46] transition-colors hover:bg-[#D1FAE5]"
                      >
                        + Registrar entrada
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleShortcutViewOrders(false)}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Ver pedidos
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection("notifications")}
                      className="rounded-xl border border-[#B94417]/40 bg-[#FFF8F0] px-4 py-2.5 text-xs font-bold text-[#192B46] hover:bg-amber-100"
                    >
                      🔔 Notificaciones en celular
                    </button>
                  </div>
                </div>

                {/* Selector de Período para las Ventas */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-500">
                      Período de ventas:
                    </span>
                    {(
                      [
                        { id: "ALL", label: "Todo el historial" },
                        { id: "TODAY", label: "Hoy" },
                        { id: "LAST_7_DAYS", label: "Últimos 7 días" },
                        { id: "LAST_30_DAYS", label: "Últimos 30 días" },
                      ] as const
                    ).map((pOpt) => (
                      <button
                        key={pOpt.id}
                        type="button"
                        onClick={() => setDashboardPeriod(pOpt.id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          dashboardPeriod === pOpt.id
                            ? "bg-slate-900 text-white"
                            : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {pOpt.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-slate-500">
                    Catálogo activo:{" "}
                    <strong className="text-slate-900">
                      {data.products.filter((p) => p.status === "ACTIVE").length} productos publicados
                    </strong>
                  </span>
                </div>
              </div>

              {/* 4 Tarjetas Accionables con Período y Enlace a la Pantalla Filtrada */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {/* 1. Ventas del período seleccionado */}
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        Ventas confirmadas
                      </span>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-[#192B46]">
                        {periodMetrics.periodLabel}
                      </span>
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                      {cop(periodMetrics.salesCop)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {periodMetrics.paidOrdersCount} pedidos pagados · {periodMetrics.unitsSold} unidades vendidas
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection("analytics")}
                    className="mt-4 text-left text-xs font-bold text-[#192B46] hover:underline"
                  >
                    Ver reportes de ventas →
                  </button>
                </div>

                {/* 2. Pedidos que requieren atención */}
                <div
                  className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs ${
                    ordersRequiringAttention.length > 0
                      ? "border-amber-300 bg-amber-50/40"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        Pedidos por atender
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        En tiempo real
                      </span>
                    </div>
                    <p
                      className={`mt-2 font-mono text-2xl font-bold ${
                        ordersRequiringAttention.length > 0
                          ? "text-amber-900"
                          : "text-emerald-700"
                      }`}
                    >
                      {ordersRequiringAttention.length}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {ordersRequiringAttention.length === 0
                        ? "Todos los pedidos están al día."
                        : "Pendientes de confirmar pago, validar dirección o despachar."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleShortcutViewOrders(true)}
                    className="mt-4 text-left text-xs font-bold text-[#192B46] hover:underline"
                  >
                    Ver pedidos que requieren atención →
                  </button>
                </div>

                {/* 3. Productos con stock bajo */}
                <div
                  className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs ${
                    lowStockProductsList.length > 0
                      ? "border-amber-300 bg-amber-50/40"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        Productos con stock bajo
                      </span>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                        Alerta de reposición
                      </span>
                    </div>
                    <p
                      className={`mt-2 font-mono text-2xl font-bold ${
                        lowStockProductsList.length > 0
                          ? "text-amber-800"
                          : "text-emerald-700"
                      }`}
                    >
                      {lowStockProductsList.length}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {lowStockProductsList.length === 0
                        ? "Ningún producto está por debajo del stock mínimo."
                        : `Por debajo del stock mínimo: ${lowStockProductsList
                            .slice(0, 2)
                            .map((i) => i.product.reference)
                            .join(", ")}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInventoryExternalStatusFilter("LOW_STOCK");
                      setSection("inventory");
                    }}
                    className="mt-4 text-left text-xs font-bold text-[#192B46] hover:underline"
                  >
                    Ver productos con stock bajo →
                  </button>
                </div>

                {/* 4. Productos no disponibles / agotados */}
                <div
                  className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs ${
                    unavailableOrOutOfStockList.length > 0
                      ? "border-red-200 bg-red-50/30"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        Productos no disponibles
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        Agotados o en borrador
                      </span>
                    </div>
                    <p
                      className={`mt-2 font-mono text-2xl font-bold ${
                        unavailableOrOutOfStockList.length > 0
                          ? "text-red-700"
                          : "text-emerald-700"
                      }`}
                    >
                      {unavailableOrOutOfStockList.length}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {unavailableOrOutOfStockList.length === 0
                        ? "Todos tus productos están publicados y con unidades para vender."
                        : "Productos con 0 unidades disponibles o guardados en borrador/archivados."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInventoryExternalStatusFilter("OUT_OF_STOCK");
                      setSection("inventory");
                    }}
                    className="mt-4 text-left text-xs font-bold text-[#192B46] hover:underline"
                  >
                    Revisar disponibilidad en inventario →
                  </button>
                </div>
              </div>

              {/* Explicación en Español Sencillo: "¿Qué requiere tu atención hoy?" */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                <h3 className="text-base font-bold text-slate-900">
                  ¿Qué requiere tu atención ahora mismo?
                </h3>
                {ordersRequiringAttention.length === 0 &&
                lowStockProductsList.length === 0 &&
                unavailableOrOutOfStockList.length === 0 ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-[#FFF8F0]/70 p-4 text-xs text-emerald-950">
                    <div>
                      <strong className="text-sm text-[#192B46]">
                        ✓ Todo está al día en tu tienda
                      </strong>
                      <p className="mt-0.5 text-slate-700">
                        Tus {data.products.length} productos tienen unidades disponibles por encima del stock mínimo y no hay pedidos atrasados pendientes de atención.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setSection("inventory")}
                        className="rounded-xl bg-[#192B46] px-3.5 py-2 font-bold text-white hover:bg-[#111E33]"
                      >
                        Revisar inventario
                      </button>
                    </div>
                  </div>
                ) : (
                  <ul className="mt-3 space-y-2.5 text-xs">
                    {ordersRequiringAttention.map((ord) => (
                      <li
                        key={ord.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5"
                      >
                        <div>
                          <span className="rounded bg-amber-200 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-950">
                            {ord.paymentProvider === "MANUAL_TRANSFER" &&
                            (ord.paymentStatus === "pending" || ord.paymentStatus === "on_hold")
                              ? "Transferencia pendiente de verificación"
                              : "PEDIDO POR ATENDER"}
                          </span>
                          <strong className="ml-2 text-slate-900">
                            {ord.orderNumber} — {ord.customerName} ({cop(ord.total)})
                          </strong>
                          <p className="mt-1 text-slate-700">
                            {ord.paymentProvider === "MANUAL_TRANSFER" &&
                            (ord.paymentStatus === "pending" || ord.paymentStatus === "on_hold")
                              ? `Transferencia pendiente de verificación (${
                                  ord.transferReconciliation?.channelLabel ??
                                  ord.paymentMethodLabel
                                }) · Pagas hoy: ${cop(ord.amountDueNowCop ?? ord.total)} · Pagas al recibir: ${cop(
                                  ord.remainingBalanceOnDeliveryCop ?? 0,
                                )}`
                              : ord.paymentProvider === "CASH_ON_DELIVERY" &&
                                  ord.codControl?.confirmationStatus === "AWAITING_CONFIRMATION"
                                ? "Contra Entrega: falta confirmar teléfono y dirección con el cliente antes de despachar."
                                : ord.paymentStatus === "pending"
                                  ? "Pago pendiente de confirmación."
                                  : "Listo para preparar paquete y generar guía de envío."}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                try {
                                  const res = await adminDeleteOrderAction(ord.id);
                                  if (!res || ("ok" in res && !res.ok)) {
                                    showToast(
                                      "err",
                                      (res && "error" in res && res.error) ||
                                        "No se pudo eliminar el pedido.",
                                    );
                                    return;
                                  }
                                  await refreshSnapshot();
                                  showToast("ok", `Pedido ${ord.orderNumber} eliminado y stock liberado.`);
                                } catch (e) {
                                  showToast("err", e instanceof Error ? e.message : "Error");
                                }
                              })
                            }
                            className="rounded-xl border border-red-200 bg-white px-3 py-2 font-semibold text-red-700 hover:bg-red-50"
                          >
                            🗑 Eliminar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleShortcutViewOrders(true)}
                            className="rounded-xl bg-slate-900 px-3.5 py-2 font-bold text-white hover:bg-slate-800"
                          >
                            Atender pedido →
                          </button>
                        </div>
                      </li>
                    ))}

                    {lowStockProductsList.map((item) => (
                      <li
                        key={item.product.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5"
                      >
                        <div>
                          <span className="rounded bg-amber-200 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-950">
                            STOCK BAJO
                          </span>
                          <strong className="ml-2 text-slate-900">
                            [{item.product.reference}] {item.product.title}
                          </strong>
                          <p className="mt-1 text-slate-700">
                            Quedan <strong>{item.disponibles} unidades disponibles para vender</strong> (tu stock mínimo configurado es {item.stockMinimo} uds).
                          </p>
                        </div>
                        {canWriteInventory && (
                          <button
                            type="button"
                            onClick={() =>
                              handleShortcutRegisterEntry(item.product.variants[0]?.id)
                            }
                            className="rounded-xl bg-[#192B46] px-3.5 py-2 font-bold text-white hover:bg-[#111E33]"
                          >
                            + Registrar entrada →
                          </button>
                        )}
                      </li>
                    ))}

                    {unavailableOrOutOfStockList.map((item) => (
                      <li
                        key={`oos-${item.product.id}`}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/60 p-3.5"
                      >
                        <div>
                          <span className="rounded bg-red-200 px-2 py-0.5 font-mono text-[10px] font-bold text-red-950">
                            {item.disponibles === 0 ? "AGOTADO" : item.product.status}
                          </span>
                          <strong className="ml-2 text-slate-900">
                            [{item.product.reference}] {item.product.title}
                          </strong>
                          <p className="mt-1 text-slate-700">
                            {item.disponibles === 0
                              ? "Tiene 0 unidades disponibles para vender en la tienda."
                              : "Este producto no está publicado actualmente en la tienda pública."}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            item.disponibles === 0
                              ? handleShortcutRegisterEntry(item.product.variants[0]?.id)
                              : setSection("products")
                          }
                          className="rounded-xl bg-[#192B46] px-3.5 py-2 font-bold text-white hover:bg-[#111E33]"
                        >
                          {item.disponibles === 0
                            ? "+ Registrar entrada →"
                            : "Revisar producto →"}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Resumen de Productos e Inventario + Movimientos Recientes */}
              <div className="grid gap-6 xl:grid-cols-12">
                {/* Columna Izquierda: ¿Qué productos tengo y cuántas unidades puedo vender? */}
                <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 xl:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        ¿Qué productos tengo y cuántas unidades puedo vender?
                      </h3>
                      <p className="text-xs text-slate-500">
                        Resumen consolidado de tus productos en todas las bodegas.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection("inventory")}
                      className="text-xs font-bold text-[#192B46] hover:underline"
                    >
                      Ir a Inventario completo →
                    </button>
                  </div>

                  {/* Vista en Tarjetas para Celular (< 768px) — Maquetación Limpia Sin Desbordes */}
                  <div className="mt-4 space-y-3 md:hidden">
                    {productInventoryOverview.map((item) => (
                      <div
                        key={`mob-ov-${item.product.id}`}
                        className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={
                                item.product.images[0]?.url ||
                                "/images/products/IMG_7046.webp"
                              }
                              alt={item.product.title}
                              className="size-12 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-mono text-[11px] font-bold text-[#192B46]">
                                  {item.product.reference}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  · {item.product.category}
                                </span>
                              </div>
                              <p className="line-clamp-2 font-semibold leading-snug text-slate-900">
                                {item.product.title}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${item.statusInfo.badgeClass}`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${item.statusInfo.dotClass}`}
                            />
                            {item.statusInfo.label}
                          </span>
                        </div>

                        <div className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-lg border border-slate-200 bg-white p-2 text-center text-[11px]">
                          <div>
                            <span className="block text-[10px] text-slate-500">Existencias</span>
                            <strong className="font-mono font-bold tabular-nums text-slate-900">
                              {item.existencias}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-[10px] text-slate-500">Reservadas</span>
                            <strong className="font-mono font-bold tabular-nums text-blue-800">
                              {item.reservadas}
                            </strong>
                          </div>
                          <div className="rounded bg-[#FFF8F0] py-0.5">
                            <span className="block text-[10px] font-semibold text-[#192B46]">
                              Disponibles
                            </span>
                            <strong className="font-mono font-bold tabular-nums text-[#192B46]">
                              {item.disponibles} uds
                            </strong>
                          </div>
                        </div>

                        {canWriteInventory && item.product.variants[0] && (
                          <div className="mt-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                handleShortcutRegisterEntry(item.product.variants[0]!.id)
                              }
                              className="w-full rounded-lg bg-[#192B46] px-3 py-1.5 text-center text-[11px] font-bold text-white sm:w-auto"
                            >
                              + Registrar entrada
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Tabla para Tablet y Escritorio (>= 768px) — Columnas Estables y Alineadas */}
                  <div className="mt-4 hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[580px] table-auto text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="pb-2.5 pr-3 font-bold">Producto</th>
                          <th className="px-2.5 pb-2.5 text-right font-bold whitespace-nowrap">
                            Existencias
                          </th>
                          <th className="px-2.5 pb-2.5 text-right font-bold whitespace-nowrap">
                            Reservadas
                          </th>
                          <th className="px-2.5 pb-2.5 text-right font-bold text-[#192B46] whitespace-nowrap">
                            Disponibles
                          </th>
                          <th className="px-2.5 pb-2.5 text-center font-bold whitespace-nowrap">
                            Estado
                          </th>
                          <th className="pl-2.5 pb-2.5 text-right font-bold whitespace-nowrap">
                            Acción
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {productInventoryOverview.map((item) => (
                          <tr key={item.product.id} className="align-middle">
                            <td className="max-w-[280px] py-3 pr-3">
                              <div className="flex min-w-0 items-center gap-2.5">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={
                                    item.product.images[0]?.url ||
                                    "/images/products/IMG_7046.webp"
                                  }
                                  alt={item.product.title}
                                  className="size-10 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                                />
                                <div className="min-w-0 flex-1">
                                  <span className="font-mono text-[11px] font-bold text-[#192B46]">
                                    {item.product.reference}
                                  </span>{" "}
                                  ·{" "}
                                  <span className="text-[11px] text-slate-500">
                                    {item.product.category}
                                  </span>
                                  <p className="truncate font-semibold text-slate-900">
                                    {item.product.title}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-2.5 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-slate-800">
                              {item.existencias}
                            </td>
                            <td className="px-2.5 py-3 text-right font-mono tabular-nums whitespace-nowrap text-blue-800">
                              {item.reservadas}
                            </td>
                            <td className="px-2.5 py-3 text-right whitespace-nowrap">
                              <span className="inline-block rounded-lg bg-[#FFF8F0] px-2.5 py-0.5 font-mono font-bold tabular-nums text-[#192B46]">
                                {item.disponibles} uds
                              </span>
                            </td>
                            <td className="px-2.5 py-3 text-center whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${item.statusInfo.badgeClass}`}
                              >
                                <span
                                  className={`size-1.5 rounded-full ${item.statusInfo.dotClass}`}
                                />
                                {item.statusInfo.label}
                              </span>
                            </td>
                            <td className="py-3 pl-2.5 text-right whitespace-nowrap">
                              {canWriteInventory && item.product.variants[0] && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleShortcutRegisterEntry(
                                      item.product.variants[0]!.id,
                                    )
                                  }
                                  className="rounded-lg border border-slate-300 bg-[#FFF8F0] px-2.5 py-1 text-[11px] font-bold text-[#192B46] hover:bg-[#192B46] hover:text-white"
                                >
                                  + Entrada
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Columna Derecha: Movimientos Recientes de Inventario ("¿Qué cambió y por qué?") */}
                <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 xl:col-span-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Movimientos recientes de inventario
                      </h3>
                      <p className="text-xs text-slate-500">
                        ¿Qué cambió en tus unidades y por qué?
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection("inventory")}
                      className="text-xs font-bold text-[#192B46] hover:underline"
                    >
                      Ver historial →
                    </button>
                  </div>

                  {data.inventoryMovements.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                      <p className="font-bold text-slate-700">
                        Sin movimientos recientes registrados
                      </p>
                      <p className="mt-1">
                        Tu inventario se encuentra en su estado inicial verificado. Cada vez que registres una entrada, un ajuste o se realice una venta, verás aquí quién lo hizo, cuándo y el motivo.
                      </p>
                      {canWriteInventory && (
                        <button
                          type="button"
                          onClick={() => handleShortcutRegisterEntry()}
                          className="mt-3 rounded-xl bg-[#192B46] px-3.5 py-2 font-bold text-white hover:bg-[#111E33]"
                        >
                          + Registrar primera entrada
                        </button>
                      )}
                    </div>
                  ) : (
                    <ul className="mt-4 space-y-2.5">
                      {data.inventoryMovements.slice(0, 6).map((mov) => {
                        const prod = data.products.find((p) => p.id === mov.productId);
                        return (
                          <li
                            key={mov.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <strong className="line-clamp-1 text-slate-900">
                                {mov.productTitle ?? prod?.title ?? mov.sku}
                              </strong>
                              <span
                                className={`shrink-0 font-mono font-bold ${
                                  mov.quantityDelta > 0
                                    ? "text-emerald-700"
                                    : mov.quantityDelta < 0
                                      ? "text-red-700"
                                      : "text-slate-700"
                                }`}
                              >
                                {mov.quantityDelta > 0
                                  ? `+${mov.quantityDelta} uds`
                                  : `${mov.quantityDelta} uds`}
                              </span>
                            </div>
                            <p className="mt-0.5 text-slate-600">{mov.reason}</p>
                            <div className="mt-1 flex flex-wrap items-center justify-between text-[11px] text-slate-500">
                              <span>
                                Disp: {mov.previousAvailable} →{" "}
                                <strong className="text-slate-800">
                                  {mov.newAvailable} uds
                                </strong>
                              </span>
                              <span>
                                {mov.userResponsible} ·{" "}
                                {new Date(mov.timestamp).toLocaleString("es-CO", { timeZone: "UTC" })}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              2. PEDIDOS Y VENTAS (ORD-2026-XXXXXX)
             ================================================================ */}
          {section === "orders" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Gestión de Pedidos Online y Contra Entrega
                  </h3>
                  <p className="text-xs text-slate-500">
                    Filtra rápidamente los pedidos que requieren tu atención hoy para confirmar pago, validar dirección o despachar.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOrdersAttentionFilterOnly(false);
                      setShowUncompletedGatewayAttempts(false);
                    }}
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                      !ordersAttentionFilterOnly && !showUncompletedGatewayAttempts
                        ? "bg-[#192B46] text-white"
                        : "border border-slate-300 bg-slate-50 text-slate-700"
                    }`}
                  >
                    ✓ Pedidos Confirmados y Contra Entrega ({confirmedAndTransferOrders.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOrdersAttentionFilterOnly(true);
                      setShowUncompletedGatewayAttempts(false);
                    }}
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                      ordersAttentionFilterOnly && !showUncompletedGatewayAttempts
                        ? "bg-amber-500 text-slate-950"
                        : "border border-amber-300 bg-amber-50 text-amber-900"
                    }`}
                  >
                    ⚠ Requieren atención ({ordersRequiringAttention.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowUncompletedGatewayAttempts(true);
                      setOrdersAttentionFilterOnly(false);
                    }}
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                      showUncompletedGatewayAttempts
                        ? "bg-slate-800 text-white"
                        : "border border-slate-300 bg-slate-50 text-slate-600"
                    }`}
                  >
                    ⏳ Intentos en pasarela sin pagar ({uncompletedGatewayAttempts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        "pedidos-samba-pet.csv",
                        [
                          "Referencia",
                          "Fecha",
                          "Cliente",
                          "Documento",
                          "Ciudad",
                          "Modalidad / Canal",
                          "Estado Pedido",
                          "Estado Pago",
                          "Estado Envío",
                          "Pagas hoy COP",
                          "Pagas al recibir COP",
                          "Abono Verificado COP",
                          "Liquidación Transportadora",
                          "Total COP",
                        ],
                        confirmedAndTransferOrders.map((o) => [
                          o.orderNumber,
                          o.createdAt,
                          o.customerName,
                          o.customerDocument,
                          o.shippingAddress.city,
                          o.transferReconciliation?.channelLabel ?? o.paymentMethodLabel,
                          o.status,
                          o.paymentStatus,
                          o.fulfillmentStatus,
                          o.amountDueNowCop ?? o.total,
                          o.remainingBalanceOnDeliveryCop ?? 0,
                          o.paidAmountCop ?? (o.paymentStatus === "paid" ? o.total : 0),
                          o.codControl?.carrierSettlementStatus ?? "NOT_APPLICABLE",
                          o.total,
                        ]),
                      )
                    }
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    ↓ Exportar Pedidos CSV
                  </button>
                </div>
              </div>

              {/* Configuración Global de Contra Entrega (Coordinadora) y Controles de Pedidos Rechazados */}
              <div className="rounded-2xl border border-emerald-700/25 bg-emerald-50/40 p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#192B46] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        🚚 Transportadora Preferida Contra Entrega: COORDINADORA
                      </span>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                        {data.codSettings?.automatedMessagingConfigured
                          ? "API Mensajería Automática Activa"
                          : "Confirmación Manual Activa (Sin API de WhatsApp/SMS configurada)"}
                      </span>
                    </div>
                    <h4 className="mt-2 text-sm font-bold text-slate-900">
                      Controles Operativos para Reducción de Rechazos en Contra Entrega (COD)
                    </h4>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Los pedidos 100% prepagados en línea tienen <strong>Envío Gratis ($0 COP)</strong> para el cliente (conservando el costo interno de transportadora). Los pedidos Contra Entrega requieren confirmación de dirección/teléfono y permiten la modalidad <em>&ldquo;Paga el envío ahora y los productos al recibir&rdquo;</em>.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs">
                      🔒 Contra Entrega total sin anticipo (COD_FULL_ON_DELIVERY): Bloqueado para pedidos nuevos (solo consulta histórica)
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                {(showUncompletedGatewayAttempts
                  ? uncompletedGatewayAttempts
                  : ordersAttentionFilterOnly
                    ? ordersRequiringAttention
                    : confirmedAndTransferOrders
                ).length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
                    <p className="text-sm font-bold text-slate-900">
                      {showUncompletedGatewayAttempts
                        ? "No hay intentos abandonados en pasarela"
                        : "Aún no hay pedidos confirmados o por verificar comprobante en esta vista"}
                    </p>
                    <p className="mt-1">
                      {showUncompletedGatewayAttempts
                        ? "Aquí solo se listan las sesiones donde alguien abrió Wompi o Mercado Pago y cerró la ventana sin pagar (su reserva temporal expira a los 30 minutos)."
                        : "Cuando un cliente complete su pago en Wompi Bancolombia, Mercado Pago o Contra Entrega con Envío Prepagado, aparecerá aquí al instante."}
                    </p>
                  </div>
                ) : (
                  (showUncompletedGatewayAttempts
                    ? uncompletedGatewayAttempts
                    : ordersAttentionFilterOnly
                      ? ordersRequiringAttention
                      : confirmedAndTransferOrders
                  )
                    .filter((o) => {
                      if (transferChannelFilter !== "ALL") {
                        const ch =
                          o.transferChannel ?? o.transferReconciliation?.channel;
                        if (ch !== transferChannelFilter) return false;
                      }
                      if (!searchQuery.trim()) return true;
                      return `${o.orderNumber} ${o.customerName} ${o.customerEmail} ${o.shippingAddress.city} ${o.paymentMethodLabel} ${o.transferReconciliation?.channelLabel ?? ""}`
                        .toLowerCase()
                        .includes(searchQuery.toLowerCase());
                    })
                    .map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#192B46]">
                              {ord.orderNumber}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                              Estado: {ord.status.toUpperCase()}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                ord.paymentStatus === "paid"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : ord.paymentProvider === "MANUAL_TRANSFER"
                                    ? "bg-purple-100 text-purple-900"
                                    : ord.paymentProvider === "CASH_ON_DELIVERY"
                                      ? "bg-blue-100 text-blue-900"
                                      : ord.paymentStatus === "failed" || ord.paymentStatus === "expired"
                                        ? "bg-red-100 text-red-800"
                                        : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {ord.paymentProvider === "MANUAL_TRANSFER" &&
                              (ord.paymentStatus === "pending" || ord.paymentStatus === "on_hold")
                                ? `Transferencia pendiente de verificación · ${
                                    ord.transferReconciliation?.channelLabel ?? ord.paymentMethodLabel
                                  }`
                                : isUncompletedGatewayAttempt(ord)
                                  ? `⏳ EN PASARELA ${ord.paymentProvider} · COMPRA NO COMPLETADA AÚN`
                                  : ord.paymentProvider === "CASH_ON_DELIVERY" && ord.paymentStatus !== "paid"
                                    ? `📦 CONTRA ENTREGA · POR RECAUDAR (${ord.paymentTransactionRef})`
                                    : `Pago: ${(ord.paymentLifecycleStatus ?? ord.paymentStatus).toUpperCase()} (${ord.paymentProvider} · ${ord.paymentTransactionRef})`}
                            </span>
                            <span className="rounded-full bg-cyan-100 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-900">
                              Cumplimiento: {(ord.fulfillmentLifecycleStatus ?? ord.fulfillmentStatus).toUpperCase()}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-700">
                            <strong>{ord.customerName}</strong> ({ord.customerDocument}) ·{" "}
                            {ord.customerEmail} · {ord.customerPhone}
                          </p>
                          <p className="text-xs text-slate-500">
                            Entrega: {ord.shippingAddress.addressLine1},{" "}
                            {ord.shippingAddress.city} ({ord.shippingAddress.department})
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-2">
                          <p className="font-mono text-base font-bold text-slate-900">
                            {cop(ord.total)}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {(ord.paymentStatus === "paid" ||
                              ord.paymentStatus === "partially_paid" ||
                              ord.paymentProvider === "CASH_ON_DELIVERY") &&
                              ord.status !== "cancelled" &&
                              (["PROCESSING", "PACKED", "SHIPPED", "DELIVERED"] as OrderFulfillmentLifecycleStatus[]).map(
                                (fStage) => (
                                  <button
                                    key={fStage}
                                    type="button"
                                    onClick={() =>
                                      startTransition(async () => {
                                        try {
                                          await adminUpdateOrderFulfillmentAction({
                                            orderId: ord.id,
                                            fulfillmentLifecycleStatus: fStage,
                                          });
                                          await refreshSnapshot();
                                          showToast(
                                            "ok",
                                            fStage === "DELIVERED" &&
                                              (ord.paymentProvider === "CASH_ON_DELIVERY" ||
                                                ord.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID")
                                              ? `Pedido Contra Entrega ${ord.orderNumber} entregado y recaudo confirmado automáticamente.`
                                              : `Pedido ${ord.orderNumber} actualizado a cumplimiento ${fStage}.`,
                                          );
                                        } catch (e) {
                                          showToast("err", e instanceof Error ? e.message : "Error");
                                        }
                                      })
                                    }
                                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                      ord.fulfillmentLifecycleStatus === fStage
                                        ? "border-[#192B46] bg-[#192B46] text-white"
                                        : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                    }`}
                                  >
                                    → {fStage}
                                  </button>
                                ),
                              )}
                            {(ord.paymentStatus === "pending" ||
                              ord.paymentStatus === "on_hold" ||
                              ord.paymentStatus === "partially_paid") &&
                              ord.status !== "cancelled" &&
                              (ord.paymentProvider === "CASH_ON_DELIVERY" ||
                                ord.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID") && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    startTransition(async () => {
                                      try {
                                        const res = await adminUpdateOrderStatusAction({
                                          orderId: ord.id,
                                          action: "CONFIRM_PAYMENT",
                                        });
                                        if (res && "ok" in res && !res.ok) {
                                          showToast("err", res.error || "No se pudo confirmar el recaudo.");
                                          return;
                                        }
                                        await refreshSnapshot();
                                        showToast(
                                          "ok",
                                          `Recaudo Contra Entrega confirmado para ${ord.orderNumber}.`,
                                        );
                                      } catch (e) {
                                        showToast("err", e instanceof Error ? e.message : "Error");
                                      }
                                    })
                                  }
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                                >
                                  ✓ Confirmar Recaudo Contra Entrega
                                </button>
                              </div>
                            )}

                            {(ord.paymentStatus === "paid" ||
                              ord.paymentStatus === "partially_paid" ||
                              (ord.paymentProvider === "CASH_ON_DELIVERY" &&
                                ord.codControl?.codPaymentMode !== "COD_SHIPPING_PREPAID")) &&
                              ord.fulfillmentStatus !== "fulfilled" &&
                              ord.status !== "cancelled" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShpOrderId(ord.id);
                                    setSection("shipping");
                                  }}
                                  className="rounded-lg bg-[#192B46] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#111E33]"
                                >
                                  Despachar / Crear Guía
                                </button>
                              )}

                            {ord.fulfillmentStatus !== "fulfilled" &&
                              ord.status !== "cancelled" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    startTransition(async () => {
                                      try {
                                        const res = await adminUpdateOrderStatusAction({
                                          orderId: ord.id,
                                          action: "CANCEL_ORDER",
                                          reason: "Cancelado por operador administrativo",
                                        });
                                        await refreshSnapshot();
                                        if (res && "ok" in res && !res.ok) {
                                          showToast("err", res.error || "No se pudo cancelar el pedido.");
                                          return;
                                        }
                                        showToast(
                                          "ok",
                                          `Pedido ${ord.orderNumber} cancelado y stock liberado a Disponible.`,
                                        );
                                      } catch (e) {
                                        showToast("err", e instanceof Error ? e.message : "Error");
                                      }
                                    })
                                  }
                                  className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                                >
                                  Cancelar y Liberar Stock
                                </button>
                              )}

                            <Link
                              href={`/admin/orders/${encodeURIComponent(ord.id)}`}
                              className="rounded-lg bg-[#192B46] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#111E33]"
                            >
                              🔍 Trazabilidad 360° ↗
                            </Link>

                            <Link
                              href={`/rastrear?orden=${encodeURIComponent(ord.orderNumber)}&token=${encodeURIComponent(ord.trackingToken)}`}
                              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Link Rastreo Seguro ↗
                            </Link>

                            <button
                              type="button"
                              onClick={async () => {
                                const prevOrders = data.orders;
                                setData((prev) => ({
                                  ...prev,
                                  orders: prev.orders.filter((o) => o.id !== ord.id),
                                }));
                                try {
                                  const res = await adminDeleteOrderAction(ord.id);
                                  if (!res || ("ok" in res && !res.ok)) {
                                    setData((prev) => ({ ...prev, orders: prevOrders }));
                                    showToast(
                                      "err",
                                      (res && "error" in res && res.error) ||
                                        "No se pudo eliminar el pedido.",
                                    );
                                    return;
                                  }
                                  await refreshSnapshot();
                                  showToast("ok", `Pedido ${ord.orderNumber} eliminado permanentemente.`);
                                } catch (e) {
                                  setData((prev) => ({ ...prev, orders: prevOrders }));
                                  showToast("err", e instanceof Error ? e.message : "Error");
                                }
                              }}
                              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-400 hover:text-red-700"
                            >
                              🗑 Eliminar
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 grid gap-4 md:grid-cols-2">
                        <div>
                          <p className="text-[11px] font-semibold uppercase text-slate-400">
                            Artículos y Snapshot de Precios
                          </p>
                          <ul className="mt-1.5 space-y-1 text-xs">
                            {ord.items.map((item) => {
                              const bLine = item.businessLineSnapshot ?? "WATER_FILTERS";
                              return (
                                <li key={item.id} className="flex justify-between">
                                  <span>
                                    <span
                                      className={`mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                        bLine === "ECOLOGICAL_PRODUCTS"
                                          ? "bg-emerald-100 text-emerald-900"
                                          : "bg-sky-100 text-sky-900"
                                      }`}
                                    >
                                      {BUSINESS_LINE_LABELS[bLine]}
                                    </span>
                                    {item.quantity}x [{item.sku}] {item.productTitle} (
                                    {item.presentationSnapshot ?? item.variantTitle})
                                    {item.isBundle && (
                                      <span className="ml-1.5 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800">
                                        PACK / BOM
                                      </span>
                                    )}
                                  </span>
                                  <span className="font-mono font-semibold">
                                    {cop(item.lineTotal)}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>

                        <div>
                          <p className="text-[11px] font-semibold uppercase text-slate-400">
                            Asignación Física de Bodega (Componentes)
                          </p>
                          <ul className="mt-1.5 space-y-1 text-xs">
                            {ord.allocations.map((alloc) => (
                              <li key={alloc.id} className="flex justify-between font-mono">
                                <span>
                                  {alloc.quantity}x {alloc.sku} → Bodega {alloc.warehouseId}
                                </span>
                                <span className="font-semibold text-slate-700">
                                  [{alloc.status}]
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {/* Panel de Controles Contra Entrega / Envío Gratis y Liquidación Coordinadora */}
                      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-800">
                              Modalidad:{" "}
                              {ord.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID"
                                ? "📦 Contra Entrega con Envío Prepagado (Pago Parcial)"
                                : ord.codControl?.codPaymentMode === "COD_FULL_ON_DELIVERY"
                                  ? "📦 Contra Entrega Total al Recibir"
                                  : "💳 Pago 100% Online Prepagado (Envío Gratis Cliente)"}
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700">
                              Envío Cliente: {ord.shippingCost === 0 ? "Envío gratis ($0)" : cop(ord.shippingCost)}
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600">
                              Costo Interno Transportadora: {cop(ord.internalCarrierCostCop ?? ord.shippingCost)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                            <span className="rounded bg-emerald-100 px-2 py-0.5 font-bold text-emerald-900">
                              Pagas hoy: {cop(ord.amountDueNowCop ?? ord.total)}
                            </span>
                            <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                              Pagas al recibir: {cop(ord.remainingBalanceOnDeliveryCop ?? 0)}
                            </span>
                            <span className="rounded bg-slate-200 px-2 py-0.5 font-bold text-slate-900">
                              Recaudado Online: {cop(ord.paidAmountCop ?? (ord.paymentStatus === "paid" ? ord.total : 0))}
                            </span>
                          </div>
                        </div>

                        {ord.transferReconciliation && (
                          <div className="mt-2.5 rounded-lg border border-purple-200 bg-purple-50/70 p-2.5 text-[11px] text-purple-950">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>
                                <strong>Canal Transferencia:</strong>{" "}
                                {ord.transferReconciliation.channelLabel} ·{" "}
                                <strong>Destinatario:</strong>{" "}
                                {ord.transferReconciliation.recipientName} (NIT{" "}
                                {ord.transferReconciliation.recipientNit})
                              </span>
                              <span className="font-mono font-bold">
                                Estado Conciliación: {ord.transferReconciliation.status}
                              </span>
                            </div>
                            {ord.transferReconciliation.confirmedAt && (
                              <p className="mt-1 font-mono text-emerald-900">
                                ✓ Abono verificado por{" "}
                                <strong>{ord.transferReconciliation.confirmedByEmail}</strong> el{" "}
                                {new Date(
                                  ord.transferReconciliation.confirmedAt,
                                ).toLocaleString("es-CO", { timeZone: "UTC" })}{" "}
                                · Importe:{" "}
                                <strong>
                                  {cop(ord.transferReconciliation.confirmedAmountCop ?? 0)}
                                </strong>{" "}
                                · Ref. Bancaria:{" "}
                                <strong>
                                  {ord.transferReconciliation.bankMovementReference}
                                </strong>
                              </p>
                            )}
                            {ord.transferReconciliation.reviewReason && (
                              <p className="mt-1 font-bold text-red-700">
                                ⚠ En revisión financiera (Guía bloqueada):{" "}
                                {ord.transferReconciliation.reviewReason}
                              </p>
                            )}
                          </div>
                        )}

                        {ord.codControl && (
                          <div className="mt-3 grid gap-3 lg:grid-cols-3">
                            {/* A. Confirmación de Pedido y Teléfono/Dirección */}
                            <div className="rounded-lg border border-slate-200 bg-white p-3">
                              <p className="text-[11px] font-bold uppercase text-slate-500">
                                A. Confirmación antes de Despacho
                              </p>
                              <p className="mt-1 font-semibold text-slate-900">
                                Estado: {ord.codControl.confirmationStatus}
                              </p>
                              {ord.codControl.confirmedAt && (
                                <p className="text-[11px] text-slate-500">
                                  Confirmado: {new Date(ord.codControl.confirmedAt).toLocaleString("es-CO", { timeZone: "UTC" })} ({ord.codControl.confirmedBy})
                                </p>
                              )}
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    startTransition(async () => {
                                      try {
                                        await adminConfirmCodOrderAction({
                                          orderId: ord.id,
                                          confirmationStatus: "CONFIRMED_MANUAL_ADMIN",
                                          channel: "PHONE_CALL",
                                          reviewNotes: "Dirección y celular verificados por operador",
                                        });
                                        await refreshSnapshot();
                                        showToast("ok", `Pedido ${ord.orderNumber} confirmado para despacho.`);
                                      } catch (e) {
                                        showToast("err", e instanceof Error ? e.message : "Error");
                                      }
                                    })
                                  }
                                  className="rounded bg-[#192B46] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#111E33]"
                                >
                                  ✓ Confirmar Dirección/Teléfono
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startTransition(async () => {
                                      try {
                                        await adminConfirmCodOrderAction({
                                          orderId: ord.id,
                                          confirmationStatus: "CONFIRMATION_REJECTED",
                                          channel: "MANUAL_ADMIN",
                                          reviewNotes: "No fue posible confirmar dirección/teléfono",
                                        });
                                        await refreshSnapshot();
                                        showToast("ok", `Confirmación rechazada para ${ord.orderNumber}.`);
                                      } catch (e) {
                                        showToast("err", e instanceof Error ? e.message : "Error");
                                      }
                                    })
                                  }
                                  className="rounded border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                                >
                                  ✕ Rechazar
                                </button>
                              </div>
                            </div>

                            {/* C. Historial de Entregas del Cliente & Puntaje Portal Coordinadora */}
                            <div className="rounded-lg border border-slate-200 bg-white p-3">
                              <p className="text-[11px] font-bold uppercase text-slate-500">
                                B. Historial de Entregas del Cliente
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    ord.codControl.customerDeliveryHistory.classification === "HAS_REFUSALS"
                                      ? "bg-red-100 text-red-800"
                                      : ord.codControl.customerDeliveryHistory.classification === "KNOWN_GOOD"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-slate-200 text-slate-800"
                                  }`}
                                >
                                  {ord.codControl.customerDeliveryHistory.classification === "UNKNOWN_HISTORY"
                                    ? "Historial desconocido (Cliente nuevo)"
                                    : ord.codControl.customerDeliveryHistory.classification === "HAS_REFUSALS"
                                      ? "Alerta: Con rechazos previos"
                                      : "Cliente con entregas exitosas"}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] text-slate-600">
                                Entregas previas: <strong>{ord.codControl.customerDeliveryHistory.previousDeliveredCount}</strong> · Rechazos:{" "}
                                <strong className="text-red-700">{ord.codControl.customerDeliveryHistory.previousRefusedCount}</strong> · Incidencias:{" "}
                                <strong>{ord.codControl.customerDeliveryHistory.unresolvedIssuesCount}</strong>
                              </p>
                              <div className="mt-2 flex items-center gap-1.5">
                                <span className="text-[11px] text-slate-500">
                                  Puntaje Portal Coordinadora:
                                </span>
                                {[95, 80, 50].map((score) => (
                                  <button
                                    key={score}
                                    type="button"
                                    onClick={() =>
                                      startTransition(async () => {
                                        try {
                                          await adminConfirmCodOrderAction({
                                            orderId: ord.id,
                                            confirmationStatus:
                                              ord.codControl?.confirmationStatus === "AWAITING_CONFIRMATION"
                                                ? "CONFIRMED_MANUAL_ADMIN"
                                                : (ord.codControl?.confirmationStatus as
                                                    | "CONFIRMED_BY_CUSTOMER"
                                                    | "CONFIRMED_MANUAL_ADMIN"
                                                    | "CONFIRMATION_REJECTED"),
                                            carrierPortalProbabilityScore: score,
                                          });
                                          await refreshSnapshot();
                                          showToast("ok", `Puntaje Coordinadora (${score}%) registrado.`);
                                        } catch (e) {
                                          showToast("err", e instanceof Error ? e.message : "Error");
                                        }
                                      })
                                    }
                                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${
                                      ord.codControl?.customerDeliveryHistory.carrierPortalProbabilityScore === score
                                        ? "border-[#192B46] bg-[#192B46] text-white"
                                        : "border-slate-300 bg-slate-50 text-slate-700"
                                    }`}
                                  >
                                    {score}%
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* D. Seguimiento de Entrega Fallida, Retorno y Liquidación de Transportadora */}
                            <div className="rounded-lg border border-slate-200 bg-white p-3">
                              <p className="text-[11px] font-bold uppercase text-slate-500">
                                C. Estado Entrega COD & Liquidación
                              </p>
                              <p className="mt-1 text-[11px] text-slate-700">
                                Entrega COD: <strong>{ord.codControl.codDeliveryStatus}</strong>
                              </p>
                              <p className="text-[11px] text-slate-700">
                                Liquidación Transportadora: <strong>{ord.codControl.carrierSettlementStatus}</strong>
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1">
                                {(
                                  [
                                    { st: "READY_FOR_DISPATCH", lbl: "Listo Despacho" },
                                    { st: "IN_TRANSIT", lbl: "En Tránsito" },
                                    { st: "DELIVERY_ATTEMPT_FAILED", lbl: "Intento Fallido" },
                                    { st: "RESCHEDULING_REQUESTED", lbl: "Reprogramar" },
                                    { st: "REFUSED", lbl: "Rechazado" },
                                    { st: "RETURNING_TO_SENDER", lbl: "En Retorno" },
                                    { st: "RETURNED", lbl: "Devuelto (Inspeccionar)" },
                                    { st: "COD_COLLECTION_CONFIRMED", lbl: "✓ Recaudado" },
                                  ] as Array<{ st: CodDeliveryLifecycleStatus; lbl: string }>
                                ).map((btn) => (
                                  <button
                                    key={btn.st}
                                    type="button"
                                    onClick={() =>
                                      startTransition(async () => {
                                        try {
                                          await adminUpdateCodDeliveryAndSettlementAction({
                                            orderId: ord.id,
                                            codDeliveryStatus: btn.st,
                                            restockReturnedGoods: btn.st === "RETURNED",
                                            inspectionCondition: "SEALED_NEW",
                                            returnCarrierCostCop:
                                              btn.st === "REFUSED" ||
                                              btn.st === "RETURNING_TO_SENDER" ||
                                              btn.st === "RETURNED"
                                                ? ord.internalCarrierCostCop ?? ord.shippingCost
                                                : undefined,
                                          });
                                          await refreshSnapshot();
                                          showToast("ok", `Estado COD actualizado a ${btn.st}.`);
                                        } catch (e) {
                                          showToast("err", e instanceof Error ? e.message : "Error");
                                        }
                                      })
                                    }
                                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                      ord.codControl?.codDeliveryStatus === btn.st
                                        ? "border-slate-900 bg-slate-900 text-white"
                                        : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                    }`}
                                  >
                                    {btn.lbl}
                                  </button>
                                ))}
                              </div>

                              <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2">
                                {(
                                  [
                                    {
                                      st: "COLLECTED_BY_CARRIER_SETTLEMENT_PENDING",
                                      lbl: "Recaudado · Pend. Giro",
                                    },
                                    {
                                      st: "SETTLEMENT_RECEIVED_BY_MERCHANT",
                                      lbl: "✓ Liquidación Recibida en Banco",
                                    },
                                  ] as Array<{ st: CodCarrierSettlementStatus; lbl: string }>
                                ).map((sBtn) => (
                                  <button
                                    key={sBtn.st}
                                    type="button"
                                    onClick={() =>
                                      startTransition(async () => {
                                        try {
                                          await adminUpdateCodDeliveryAndSettlementAction({
                                            orderId: ord.id,
                                            codDeliveryStatus:
                                              ord.codControl?.codDeliveryStatus ?? "COD_COLLECTION_CONFIRMED",
                                            carrierSettlementStatus: sBtn.st,
                                          });
                                          await refreshSnapshot();
                                          showToast("ok", `Liquidación transportadora actualizada.`);
                                        } catch (e) {
                                          showToast("err", e instanceof Error ? e.message : "Error");
                                        }
                                      })
                                    }
                                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                      ord.codControl?.carrierSettlementStatus === sBtn.st
                                        ? "border-[#192B46] bg-[#192B46] text-white"
                                        : "border-emerald-300 bg-emerald-50 text-emerald-900"
                                    }`}
                                  >
                                    {sBtn.lbl}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ================================================================
              2B. MONITOREO DE PAGOS WOMPI, CONCILIACIÓN API Y LIQUIDACIÓN BANCARIA
             ================================================================ */}
          {section === "payments" && (
            <div className="space-y-6">
              {/* Panel de Estado de Conexión Wompi Producción vs. Sandbox & Autorización del Comercio */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-0.5 font-mono text-xs font-bold ${
                          data.wompiConfig.environment === "PRODUCTION"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        ENTORNO WOMPI: {data.wompiConfig.environment}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        API: {data.wompiConfig.apiBaseUrl}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                          data.wompiConfig.isolationValid
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {data.wompiConfig.isolationValid
                          ? "✓ AISLAMIENTO SANDBOX/PROD VERIFICADO"
                          : "✕ VIOLACIÓN DE AISLAMIENTO DE LLAVES"}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-bold text-slate-900">
                      Control de Pagos Reales Wompi Colombia (COP) & Autorización Explícita del Comercio
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      En modo PRODUCCIÓN los pagos simulados están bloqueados al 100% y toda transacción se verifica contra{" "}
                      <code className="font-mono">https://production.wompi.co/v1/transactions</code> y firma SHA-256 de eventos.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            const info = await adminVerifyWompiMerchantAccountAction();
                            setWompiMerchantInfo(info);
                            if (info.ok) {
                              showToast(
                                "ok",
                                `Comercio Wompi verificado: ${info.legalName ?? info.name} (ID: ${info.merchantId}).`,
                              );
                            } else {
                              showToast("err", info.error ?? "No se pudo verificar cuenta en Wompi API.");
                            }
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      🔍 Verificar Comercio en API Oficial Wompi (/v1/merchants)
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            const nextAuth = !data.wompiConfig.livePaymentsAuthorized;
                            await adminSetWompiLiveAuthorizationAction(nextAuth);
                            await refreshSnapshot();
                            showToast(
                              "ok",
                              nextAuth
                                ? "Pagos reales en vivo (Wompi Producción) autorizados explícitamente por el comercio."
                                : "Pagos en vivo con Wompi Producción pausados/revocados.",
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className={`rounded-xl px-4 py-2 text-xs font-bold text-white ${
                        data.wompiConfig.livePaymentsAuthorized
                          ? "bg-red-600 hover:bg-red-700"
                          : "bg-emerald-600 hover:bg-emerald-700"
                      }`}
                    >
                      {data.wompiConfig.livePaymentsAuthorized
                        ? "⏸ Pausar Autorización de Pagos Reales"
                        : "✓ Autorizar Pagos Reales en Vivo (Comercio)"}
                    </button>
                  </div>
                </div>

                {/* Estado de Credenciales y Autorización */}
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] text-slate-500">Llave Pública (pub_prod_)</span>
                    <p className="mt-1 font-mono font-bold text-slate-900">
                      {data.wompiConfig.hasPublicKey
                        ? `✓ Configurada (${data.wompiConfig.publicKeyPrefix})`
                        : "⚠ Pendiente en .env.local"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] text-slate-500">Llave Privada (prv_prod_)</span>
                    <p className="mt-1 font-mono font-bold text-slate-900">
                      {data.wompiConfig.hasPrivateKey
                        ? "✓ Configurada (Servidor)"
                        : "⚠ Pendiente en .env.local"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] text-slate-500">Secreto Integridad SHA-256</span>
                    <p className="mt-1 font-mono font-bold text-slate-900">
                      {data.wompiConfig.hasIntegritySecret
                        ? "✓ Configurado (Servidor)"
                        : "⚠ Pendiente en .env.local"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] text-slate-500">Secreto Eventos Webhook</span>
                    <p className="mt-1 font-mono font-bold text-slate-900">
                      {data.wompiConfig.hasEventsSecret
                        ? "✓ Configurado (Servidor)"
                        : "⚠ Pendiente en .env.local"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] text-slate-500">Autorización del Comercio</span>
                    <p
                      className={`mt-1 font-mono font-bold ${
                        data.wompiConfig.livePaymentsAuthorized
                          ? "text-emerald-700"
                          : "text-amber-700"
                      }`}
                    >
                      {data.wompiConfig.livePaymentsAuthorized
                        ? "✓ AUTORIZADO PARA COBROS REALES"
                        : "🔒 PENDIENTE AUTORIZACIÓN"}
                    </p>
                  </div>
                </div>

                {wompiMerchantInfo && (
                  <div
                    className={`mt-4 rounded-xl border p-4 text-xs ${
                      wompiMerchantInfo.ok
                        ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                        : "border-amber-300 bg-amber-50 text-amber-950"
                    }`}
                  >
                    {wompiMerchantInfo.ok ? (
                      <div>
                        <strong>✓ Cuenta Oficial Wompi Verificada:</strong>{" "}
                        {wompiMerchantInfo.legalName ?? wompiMerchantInfo.name} ({wompiMerchantInfo.legalId}) · ID Comercio:{" "}
                        <code className="font-mono">{wompiMerchantInfo.merchantId}</code> · Métodos Activos:{" "}
                        <code className="font-mono">
                          {wompiMerchantInfo.acceptedPaymentMethods.join(", ") || "PSE, NEQUI, CARD, BANCOLOMBIA"}
                        </code>
                      </div>
                    ) : (
                      <div>
                        <strong>Estado de Consulta API Oficial Wompi:</strong> {wompiMerchantInfo.error}
                      </div>
                    )}
                  </div>
                )}

                {/* Formulario Directo para Pegar Llaves de Integridad y Eventos desde comercios.wompi.co */}
                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold text-slate-900">
                    Conectar Llaves de Wompi Producción — SAMBA PET S.A.S. (Desde &ldquo;Desarrollo: Programadores&rdquo; en comercios.wompi.co)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    La llave pública de <strong>SAMBA PET S.A.S.</strong> (<code className="font-mono">pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH</code>) ya está preconfigurada. Pega tu <strong>Secreto de Integridad</strong> y tu <strong>Secreto de Eventos</strong> (o edítalos en <code className="font-mono">.env.local</code> / variables de entorno). Registra en Wompi la URL de Eventos: <code className="font-mono">/api/v1/webhooks/payments</code>.
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        1. Llave Pública Samba Pet (pub_prod_...)
                      </label>
                      <input
                        value={wompiPubInput}
                        onChange={(e) => setWompiPubInput(e.target.value)}
                        placeholder="pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        2. Llave Privada (prv_prod_...)
                      </label>
                      <input
                        type="password"
                        value={wompiPrvInput}
                        onChange={(e) => setWompiPrvInput(e.target.value)}
                        placeholder="Pega aquí prv_prod_..."
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        3. Secreto Integridad (prod_integrity_...)
                      </label>
                      <input
                        type="password"
                        value={wompiIntegrityInput}
                        onChange={(e) => setWompiIntegrityInput(e.target.value)}
                        placeholder="Pega aquí prod_integrity_..."
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        4. Secreto Eventos Webhook (prod_events_...)
                      </label>
                      <input
                        type="password"
                        value={wompiEventsInput}
                        onChange={(e) => setWompiEventsInput(e.target.value)}
                        placeholder="Pega aquí prod_events_..."
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        5. Mercado Libre / Mercado Pago Access Token (APP_USR-...)
                      </label>
                      <input
                        type="password"
                        value={mpAccessTokenInput}
                        onChange={(e) => setMpAccessTokenInput(e.target.value)}
                        placeholder="Pega aquí APP_USR-..."
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        6. Mercado Libre / Mercado Pago Webhook Secret (Clave secreta)
                      </label>
                      <input
                        type="password"
                        value={mpWebhookSecretInput}
                        onChange={(e) => setMpWebhookSecretInput(e.target.value)}
                        placeholder="Pega aquí la clave secreta de Webhooks..."
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            const res = await adminSaveWompiCredentialsAction({
                              publicKey: wompiPubInput,
                              privateKey: wompiPrvInput,
                              integritySecret: wompiIntegrityInput,
                              eventsSecret: wompiEventsInput,
                              mercadoPagoAccessToken: mpAccessTokenInput,
                              mercadoPagoWebhookSecret: mpWebhookSecretInput,
                              environment: "production",
                            });
                            if (res.merchantCheck) {
                              setWompiMerchantInfo(res.merchantCheck);
                            }
                            await refreshSnapshot();
                            showToast(
                              "ok",
                              "Credenciales de Wompi Producción guardadas en .env.local y activadas en vivo.",
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error guardando llaves");
                          }
                        })
                      }
                      className="rounded-xl bg-[#192B46] px-4 py-2 text-xs font-bold text-white hover:bg-[#111E33]"
                    >
                      💾 Guardar Llaves Wompi y Conectar en Vivo
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <span className="text-xs text-slate-500">Transacciones Totales</span>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {data.analytics.paymentStats.totalTransactions}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <span className="text-xs text-slate-500">Aprobadas (APPROVED)</span>
                  <p className="mt-1 text-2xl font-bold text-emerald-700">
                    {data.analytics.paymentStats.approvedCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <span className="text-xs text-slate-500">Pendientes (PENDING)</span>
                  <p className="mt-1 text-2xl font-bold text-amber-600">
                    {data.analytics.paymentStats.pendingCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <span className="text-xs text-slate-500">Rechazadas / Expiradas</span>
                  <p className="mt-1 text-2xl font-bold text-red-600">
                    {data.analytics.paymentStats.declinedCount +
                      data.analytics.paymentStats.expiredCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <span className="text-xs text-slate-500">Webhooks Fallidos / Rechazados</span>
                  <p className="mt-1 text-2xl font-bold text-red-700">
                    {data.analytics.paymentStats.failedWebhooksCount}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Historial Transaccional Wompi, Conciliación API y Seguimiento de Desembolso Bancario
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Cada transacción registra su entorno (PRODUCTION / SANDBOX), estado en Wompi y estado de liquidación/desembolso hacia la cuenta bancaria del comercio.
                </p>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="pb-2">Referencia Wompi</th>
                        <th className="pb-2">Entorno</th>
                        <th className="pb-2">Pedido</th>
                        <th className="pb-2">ID Transacción Wompi</th>
                        <th className="pb-2">Monto (COP)</th>
                        <th className="pb-2">Estado Pago</th>
                        <th className="pb-2">Liquidación / Desembolso Bancario</th>
                        <th className="pb-2 text-right">Conciliación & Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.payments.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-3 font-mono font-bold text-[#192B46]">
                            {tx.reference}
                          </td>
                          <td className="py-3 font-mono text-[10px]">
                            <span
                              className={`rounded px-2 py-0.5 font-bold ${
                                tx.environment === "PRODUCTION"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {tx.environment ?? "SANDBOX"}
                            </span>
                          </td>
                          <td className="py-3 font-mono">{tx.orderNumber}</td>
                          <td className="py-3 font-mono text-slate-500">
                            {tx.externalTransactionId ?? "Pendiente"}
                          </td>
                          <td className="py-3 font-mono">
                            {cop(tx.amountCop)}{" "}
                            <span className="text-[10px] text-slate-400">
                              ({tx.amountInCents} cts)
                            </span>
                          </td>
                          <td className="py-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                                tx.status === "APPROVED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : tx.status === "DECLINED" || tx.status === "EXPIRED"
                                    ? "bg-red-100 text-red-800"
                                    : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {tx.status}
                            </span>
                          </td>
                          <td className="py-3">
                            {tx.settlementStatus === "SETTLED_TO_MERCHANT_BANK" ? (
                              <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                                ✓ Desembolsado en Banco ({tx.disbursementReference})
                              </span>
                            ) : tx.status === "APPROVED" ? (
                              <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-800">
                                Recaudado en Wompi · Pendiente Desembolso
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {tx.settlementStatus ?? "Pendiente"}
                              </span>
                            )}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  startTransition(async () => {
                                    try {
                                      const syncRes = await adminSyncTransactionWithWompiApiAction({
                                        orderId: tx.orderId,
                                        reference: tx.reference,
                                        externalTransactionId: tx.externalTransactionId,
                                      });
                                      await refreshSnapshot();
                                      if (syncRes.ok) {
                                        showToast(
                                          "ok",
                                          `Verificado con Wompi API (${syncRes.environment}): Estado ${syncRes.paymentLifecycleStatus}.`,
                                        );
                                      } else {
                                        showToast("err", syncRes.error);
                                      }
                                    } catch (e) {
                                      showToast("err", e instanceof Error ? e.message : "Error");
                                    }
                                  })
                                }
                                className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                ↻ Consultar API Wompi
                              </button>

                              {tx.status === "APPROVED" &&
                                tx.settlementStatus !== "SETTLED_TO_MERCHANT_BANK" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      startTransition(async () => {
                                        try {
                                          await adminMarkPaymentSettledInBankAction({
                                            paymentId: tx.id,
                                            disbursementReference: `WOMPI-BANK-${tx.reference}`,
                                          });
                                          await refreshSnapshot();
                                          showToast(
                                            "ok",
                                            `Desembolso bancario registrado para ${tx.reference}.`,
                                          );
                                        } catch (e) {
                                          showToast("err", e instanceof Error ? e.message : "Error");
                                        }
                                      })
                                    }
                                    className="rounded bg-[#192B46] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#111E33]"
                                  >
                                    🏦 Confirmar Desembolso Banco
                                  </button>
                                )}

                              {tx.status === "PENDING" &&
                                data.wompiConfig.environment === "SANDBOX" && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        startTransition(async () => {
                                          try {
                                            await adminReconcilePaymentAction({
                                              orderId: tx.orderId,
                                              reference: tx.reference,
                                              resolvedStatus: "APPROVED",
                                            });
                                            await refreshSnapshot();
                                            showToast(
                                              "ok",
                                              `Transacción Sandbox ${tx.reference} conciliada como APPROVED.`,
                                            );
                                          } catch (e) {
                                            showToast("err", e instanceof Error ? e.message : "Error");
                                          }
                                        })
                                      }
                                      className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                    >
                                      Conciliar APPROVED
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        startTransition(async () => {
                                          try {
                                            await adminReconcilePaymentAction({
                                              orderId: tx.orderId,
                                              reference: tx.reference,
                                              resolvedStatus: "EXPIRED",
                                            });
                                            await refreshSnapshot();
                                            showToast(
                                              "ok",
                                              `Transacción ${tx.reference} marcada como EXPIRED y stock liberado.`,
                                            );
                                          } catch (e) {
                                            showToast("err", e instanceof Error ? e.message : "Error");
                                          }
                                        })
                                      }
                                      className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                                    >
                                      Conciliar EXPIRED
                                    </button>
                                  </>
                                )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Registro de Eventos Webhook Wompi (Verificación de Firma Criptográfica e Idempotencia)
                </h3>
                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-[640px] w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="pb-2">Fecha</th>
                        <th className="pb-2">Evento / Proveedor</th>
                        <th className="pb-2">Referencia</th>
                        <th className="pb-2">Estado</th>
                        <th className="pb-2">Firma SHA-256</th>
                        <th className="pb-2">Resultado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.webhookEvents.map((wh) => (
                        <tr key={wh.id}>
                          <td className="py-2.5 font-mono text-[11px] text-slate-500">
                            {new Date(wh.receivedAt).toLocaleString("es-CO", { timeZone: "UTC" })}
                          </td>
                          <td className="py-2.5 font-mono">
                            {wh.provider} · {wh.eventType}
                          </td>
                          <td className="py-2.5 font-mono">{wh.reference ?? "—"}</td>
                          <td className="py-2.5 font-mono">{wh.statusReceived ?? "—"}</td>
                          <td className="py-2.5">
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                                wh.signatureValid
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {wh.signatureValid ? "✓ FIRMA VÁLIDA" : "✕ FIRMA INVÁLIDA"}
                            </span>
                          </td>
                          <td className="py-2.5">
                            {wh.duplicateIgnored
                              ? "Duplicado ignorado (Idempotente)"
                              : wh.processed
                                ? "Procesado con éxito"
                                : wh.errorMessage ?? "Rechazado"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              2C. RECUPERACIÓN AUTOMÁTICA DE CARRITOS ABANDONADOS Y ANALÍTICA DE EMAIL
             ================================================================ */}
          {section === "abandoned_carts" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Motor Automatizado de Recuperación de Carritos Abandonados (Secuencia 1h · 24h · 72h)
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Detecta carritos inactivos (&gt;{data.abandonedCartConfig.inactivityThresholdMinutes}m), respeta el consentimiento de marketing y enlaces de baja, restaura mediante token HMAC seguro y cancela recordatorios al comprar.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      try {
                        const rep = await adminProcessAbandonedCartsAction();
                        await refreshSnapshot();
                        showToast(
                          "ok",
                          `Evaluación completada: ${rep.newlyDetectedCount} detectados, ${rep.emailsScheduledCount} programados, ${rep.emailsSentCount} enviados.`,
                        );
                      } catch (e) {
                        showToast("err", e instanceof Error ? e.message : "Error");
                      }
                    })
                  }
                  className="rounded-xl bg-[#192B46] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#111E33]"
                >
                  ✉ Ejecutar Secuencia de Recuperación Ahora
                </button>
              </div>

              {/* Configuración de Umbrales de Carrito Abandonado */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Configuración de Tiempos de Detección y Recordatorios
                </h4>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Umbral Inactividad (minutos)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={abInactivityMin}
                      onChange={(e) => setAbInactivityMin(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      1er Recordatorio (horas)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={abFirstHours}
                      onChange={(e) => setAbFirstHours(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      2do Recordatorio (horas)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={abSecondHours}
                      onChange={(e) => setAbSecondHours(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      3er Recordatorio Final (horas)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={abFinalHours}
                      onChange={(e) => setAbFinalHours(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            await adminUpdateAbandonedCartConfigAction({
                              inactivityThresholdMinutes: abInactivityMin,
                              firstReminderHours: abFirstHours,
                              secondReminderHours: abSecondHours,
                              finalReminderHours: abFinalHours,
                            });
                            await refreshSnapshot();
                            showToast(
                              "ok",
                              "Parámetros de recuperación de carritos abandonados actualizados.",
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="w-full rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      💾 Guardar Tiempos
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Carritos Abandonados Detectados</span>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {data.analytics.abandonedCartAnalytics.abandonedCartsDetected}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Bajas (Unsubscribes): {data.analytics.abandonedCartAnalytics.unsubscribesCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">
                    Correos Programados / Entregados
                  </span>
                  <p className="mt-1 text-2xl font-bold text-[#192B46]">
                    {data.analytics.abandonedCartAnalytics.emailsDelivered} /{" "}
                    {data.analytics.abandonedCartAnalytics.recoveryEmailsScheduled}
                  </p>
                  <p className="mt-1 text-xs text-red-600">
                    Fallidos: {data.analytics.abandonedCartAnalytics.failedDeliveries} · Cancelados por compra:{" "}
                    {data.analytics.abandonedCartAnalytics.cancelledReminders}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">
                    Carritos y Pedidos Recuperados
                  </span>
                  <p className="mt-1 text-2xl font-bold text-emerald-700">
                    {data.analytics.abandonedCartAnalytics.recoveredCartsCount} carritos (
                    {data.analytics.abandonedCartAnalytics.recoveredOrdersCount} pedidos)
                  </p>
                  <p className="mt-1 text-xs text-emerald-600">
                    Tasa de recuperación: {data.analytics.abandonedCartAnalytics.recoveryRatePercent}%
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Ingresos Recuperados (COP)</span>
                  <p className="mt-1 text-2xl font-bold text-emerald-700">
                    {cop(data.analytics.abandonedCartAnalytics.recoveredRevenueCop)}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Listado de Carritos Persistidos y Estado de Recordatorios
                </h3>
                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-[640px] w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="pb-2">Cliente / Correo</th>
                        <th className="pb-2">Productos</th>
                        <th className="pb-2">Subtotal</th>
                        <th className="pb-2">Estado</th>
                        <th className="pb-2">Secuencia (1h / 24h / 72h)</th>
                        <th className="pb-2 text-right">Ingresos Recuperados</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.abandonedCarts.map((ac) => (
                        <tr key={ac.id}>
                          <td className="py-3">
                            <div className="font-semibold text-slate-900">{ac.customerName}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {ac.customerEmail}
                            </div>
                          </td>
                          <td className="py-3">
                            {ac.items
                              .map((i) => `${i.quantity}x [${i.sku}] ${i.productTitle}`)
                              .join(", ")}
                          </td>
                          <td className="py-3 font-mono font-semibold">
                            {cop(ac.subtotalCop)}
                          </td>
                          <td className="py-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                                ac.status === "CONVERTED" || ac.status === "RECOVERED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : ac.status === "ABANDONED"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {ac.status}
                            </span>
                          </td>
                          <td className="py-3 font-mono text-[11px]">
                            {ac.scheduledEmails.length === 0
                              ? "Sin programar"
                              : ac.scheduledEmails
                                  .map((e) => `#${e.stage}:${e.status}`)
                                  .join(" · ")}
                          </td>
                          <td className="py-3 text-right font-mono font-bold text-emerald-700">
                            {cop(ac.recoveredRevenueCop)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              3. PRODUCTOS — CATÁLOGO Y FORMULARIO EN 6 SECCIONES CLARAS
             ================================================================ */}
          {section === "products" && (
            <AdminProductsSection
              products={data.products}
              warehouses={data.warehouses}
              inventoryLevels={data.inventoryLevels}
              canWriteProducts={canWriteProducts}
              canWriteInventory={canWriteInventory}
              isPending={isPending}
              openFormRequested={openCreateProductRequested}
              onClearOpenFormRequest={() => setOpenCreateProductRequested(false)}
              editProductRequestedId={openEditProductRequestedId}
              onClearEditProductRequest={() => setOpenEditProductRequestedId(null)}
              onCreateProduct={async (input) => {
                try {
                  const res = await adminCreateProductAction(input);
                  if (!res || !res.ok) {
                    showToast(
                      "err",
                      res?.error || "Error al crear el producto.",
                    );
                    return false;
                  }
                  await refreshSnapshot();
                  showToast(
                    "ok",
                    `Producto ${res.product.reference} (${res.product.title}) guardado correctamente.`,
                  );
                  return true;
                } catch (e) {
                  showToast(
                    "err",
                    e instanceof Error ? e.message : "Error al crear el producto.",
                  );
                  return false;
                }
              }}
              onUpdateProduct={async (input) => {
                try {
                  const res = await adminUpdateProductAction(input);
                  if (!res || !res.ok) {
                    showToast(
                      "err",
                      res?.error || "Error al actualizar el producto.",
                    );
                    return false;
                  }
                  await refreshSnapshot();
                  showToast(
                    "ok",
                    `Producto ${res.product.reference} actualizado y sincronizado con la tienda pública.`,
                  );
                  return true;
                } catch (e) {
                  showToast(
                    "err",
                    e instanceof Error ? e.message : "Error al actualizar el producto.",
                  );
                  return false;
                }
              }}
              onDeleteProduct={async (productId) => {
                const prevProds = data.products;
                const prevLvls = data.inventoryLevels;
                setData((prev) => ({
                  ...prev,
                  products: prev.products.filter((p) => p.id !== productId),
                  inventoryLevels: prev.inventoryLevels.filter(
                    (l) => l.productId !== productId && l.id !== productId,
                  ),
                }));
                try {
                  const res = await adminDeleteProductAction(productId);
                  if (!res || !res.ok) {
                    setData((prev) => ({
                      ...prev,
                      products: prevProds,
                      inventoryLevels: prevLvls,
                    }));
                    showToast(
                      "err",
                      res?.error || "Error al eliminar el producto.",
                    );
                    return;
                  }
                  await refreshSnapshot();
                  showToast(
                    "ok",
                    res.archivedInstead
                      ? `Producto ${res.reference} archivado (conserva historial de pedidos).`
                      : `Producto ${res.reference} eliminado permanentemente del catálogo.`,
                  );
                } catch (e) {
                  setData((prev) => ({
                    ...prev,
                    products: prevProds,
                    inventoryLevels: prevLvls,
                  }));
                  showToast(
                    "err",
                    e instanceof Error ? e.message : "Error al eliminar el producto.",
                  );
                }
              }}
              onOpenStockEntryForVariant={(variantId, warehouseId) => {
                handleShortcutRegisterEntry(variantId, warehouseId);
              }}
              onDownloadCatalogCsv={() =>
                downloadCsv(
                  "catalogo-samba-pet.csv",
                  [
                    "Referencia",
                    "Linea de Negocio",
                    "Categoria",
                    "Estado",
                    "Producto",
                    "SKU",
                    "Presentación",
                    "Costo COP",
                    "Precio COP",
                    "Margen %",
                  ],
                  data.products.flatMap((p) =>
                    p.variants.map((v) => [
                      p.reference,
                      BUSINESS_LINE_LABELS[p.businessLine ?? "WATER_FILTERS"],
                      p.category,
                      p.status,
                      p.title,
                      v.sku,
                      v.title,
                      v.purchaseCost,
                      v.sellingPrice,
                      v.profitMarginPercent,
                    ]),
                  ),
                )
              }
            />
          )}

          {/* ================================================================
              4. INVENTARIO — EXISTENCIAS, DISPONIBLES, ENTRADAS Y MOVIMIENTOS
             ================================================================ */}
          {section === "inventory" && (
            <AdminInventorySection
              products={data.products}
              warehouses={data.warehouses}
              inventoryLevels={data.inventoryLevels}
              inventoryMovements={data.inventoryMovements}
              canWriteInventory={canWriteInventory}
              canWriteProducts={canWriteProducts}
              isPending={isPending}
              externalStatusFilter={inventoryExternalStatusFilter}
              onClearExternalFilter={() => setInventoryExternalStatusFilter(null)}
              externalModalTrigger={inventoryExternalModalTrigger}
              onClearExternalModalTrigger={() => setInventoryExternalModalTrigger(null)}
              onCreateProductShortcut={handleShortcutCreateProduct}
              onEditProductShortcut={(productId) => {
                setOpenCreateProductRequested(false);
                setOpenEditProductRequestedId(productId);
                setSection("products");
              }}
              onDeleteProductShortcut={async (productId, productTitle) => {
                const prevProds = data.products;
                const prevLvls = data.inventoryLevels;
                setData((prev) => ({
                  ...prev,
                  products: prev.products.filter((p) => p.id !== productId),
                  inventoryLevels: prev.inventoryLevels.filter(
                    (l) => l.productId !== productId && l.id !== productId,
                  ),
                }));
                try {
                  const res = await adminDeleteProductAction(productId);
                  if (!res || !res.ok) {
                    setData((prev) => ({
                      ...prev,
                      products: prevProds,
                      inventoryLevels: prevLvls,
                    }));
                    showToast(
                      "err",
                      res?.error || "Error al eliminar el producto.",
                    );
                    return;
                  }
                  await refreshSnapshot();
                  showToast(
                    "ok",
                    res.archivedInstead
                      ? `Producto "${productTitle}" (${res.reference}) archivado y retirado del stock activo.`
                      : `Producto "${productTitle}" eliminado permanentemente en 1 clic.`,
                  );
                } catch (e) {
                  setData((prev) => ({
                    ...prev,
                    products: prevProds,
                    inventoryLevels: prevLvls,
                  }));
                  showToast(
                    "err",
                    e instanceof Error ? e.message : "Error al eliminar el producto.",
                  );
                }
              }}
              onExecuteStockAction={async (input) => {
                try {
                  const res = await adminAdjustInventoryAction(input);
                  await refreshSnapshot();
                  showToast(
                    "ok",
                    `Movimiento ${res.movement.reference} guardado. Disponibles para vender ahora: ${res.level.available} uds (Existencias: ${res.level.onHand} uds).`,
                  );
                  return true;
                } catch (e) {
                  showToast(
                    "err",
                    e instanceof Error
                      ? e.message
                      : "No se pudo guardar el movimiento de inventario.",
                  );
                  return false;
                }
              }}
              onUpdateMinimumStock={async (input) => {
                try {
                  const updated = await adminUpdateLowStockThresholdAction(input);
                  await refreshSnapshot();
                  showToast(
                    "ok",
                    `Stock mínimo para ${updated.sku} actualizado a ${updated.reorderPoint} unidades.`,
                  );
                  return true;
                } catch (e) {
                  showToast(
                    "err",
                    e instanceof Error
                      ? e.message
                      : "Error al actualizar el stock mínimo.",
                  );
                  return false;
                }
              }}
              onDownloadInventoryCsv={() =>
                downloadCsv(
                  "inventario-samba-pet.csv",
                  [
                    "SKU",
                    "Producto",
                    "Linea de Negocio",
                    "Categoria",
                    "Bodega",
                    "Existencias",
                    "Reservadas",
                    "Disponibles para vender",
                    "Stock minimo",
                    "Costo Unitario COP",
                  ],
                  data.inventoryLevels.map((l) => {
                    const p = data.products.find((pr) => pr.id === l.productId);
                    const wh = data.warehouses.find((w) => w.id === l.warehouseId);
                    const bLine = p?.businessLine ?? "WATER_FILTERS";
                    return [
                      l.sku,
                      p?.title ?? l.sku,
                      BUSINESS_LINE_LABELS[bLine],
                      p?.category ?? "General",
                      wh?.code ?? l.warehouseId,
                      l.onHand,
                      l.committed + l.reserved,
                      l.available,
                      l.reorderPoint,
                      l.unitCost,
                    ];
                  }),
                )
              }
            />
          )}

          {/* ================================================================
              5. BODEGAS Y TRANSFERENCIAS (TRF-2026-XXXXXX)
             ================================================================ */}
          {section === "warehouses" && (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-3">
                {data.warehouses.map((wh) => (
                  <div
                    key={wh.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded bg-[#0F172A] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                        {wh.code}
                      </span>
                      <span className="text-xs font-semibold text-emerald-700">
                        Prioridad #{wh.priority} · {wh.status}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-sm font-bold text-slate-900">{wh.name}</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {wh.address}, {wh.city} ({wh.department})
                    </p>
                    <p className="mt-2 font-mono text-[11px] text-slate-600">
                      Ubicaciones: {wh.storageLocations.join(", ")}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            await adminDeleteWarehouseAction(wh.id);
                            await refreshSnapshot();
                            showToast("ok", `Bodega ${wh.code} eliminada y auditada.`);
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="mt-3 rounded border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                    >
                      🗑 Eliminar Bodega
                    </button>
                  </div>
                ))}
              </div>

              {/* Crear Nueva Bodega CRUD */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Crear Nueva Bodega / Centro de Distribución (CRUD)
                </h3>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <input
                    value={whCode}
                    onChange={(e) => setWhCode(e.target.value.toUpperCase())}
                    placeholder="Código (ej. BAQ-01)"
                    className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                  />
                  <input
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    placeholder="Nombre de la Bodega"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:col-span-2"
                  />
                  <input
                    value={whCity}
                    onChange={(e) => setWhCity(e.target.value)}
                    placeholder="Ciudad"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    value={whAddr}
                    onChange={(e) => setWhAddr(e.target.value)}
                    placeholder="Dirección física"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        try {
                          const created = await adminCreateWarehouseAction({
                            code: whCode,
                            name: whName || `Bodega ${whCity}`,
                            address: whAddr || `Zona Logística ${whCity}`,
                            city: whCity,
                            department: whDept,
                            priority: whPriority,
                          });
                          setWhCode("");
                          setWhName("");
                          setWhAddr("");
                          await refreshSnapshot();
                          showToast("ok", `Bodega ${created.code} creada y registrada en Auditoría.`);
                        } catch (e) {
                          showToast("err", e instanceof Error ? e.message : "Error");
                        }
                      })
                    }
                    className="rounded-lg bg-[#192B46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#111E33]"
                  >
                    + Crear Bodega
                  </button>
                </div>
              </div>

              {/* Crear Transferencia entre Bodegas */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Crear y Despachar Transferencia entre Bodegas (TRF-2026-XXXXXX)
                </h3>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Bodega Origen
                    </label>
                    <select
                      value={trfSource}
                      onChange={(e) => setTrfSource(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {data.warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code} · {w.city}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Bodega Destino
                    </label>
                    <select
                      value={trfDest}
                      onChange={(e) => setTrfDest(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {data.warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code} · {w.city}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">SKU</label>
                    <select
                      value={trfVariant}
                      onChange={(e) => setTrfVariant(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {allPhysicalVariants
                        .filter((v) => !v.isBundle)
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Cantidad a Enviar
                    </label>
                    <input
                      type="number"
                      value={trfQty}
                      onChange={(e) => setTrfQty(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            const t = await adminCreateTransferAction({
                              sourceWarehouseId: trfSource,
                              destinationWarehouseId: trfDest,
                              variantId: trfVariant,
                              quantity: trfQty,
                            });
                            await refreshSnapshot();
                            showToast(
                              "ok",
                              `Transferencia ${t.reference} en tránsito hacia ${trfDest}.`,
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="w-full rounded-lg bg-[#192B46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#111E33]"
                    >
                      Despachar Traslado
                    </button>
                  </div>
                </div>
              </div>

              {/* Historial de Transferencias */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Transferencias entre Bodegas Activas e Históricas
                </h3>
                <div className="mt-4 space-y-3">
                  {data.stockTransfers.map((trf) => {
                    const line = trf.lines[0];
                    const remaining = line
                      ? line.quantityShipped - line.quantityReceived - line.quantityDamaged
                      : 0;
                    return (
                      <div
                        key={trf.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-[#192B46]">
                            {trf.reference}
                          </span>
                          <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 font-mono uppercase">
                            {trf.status}
                          </span>
                          <p className="mt-1 text-slate-700">
                            Origen: <strong>{trf.sourceWarehouseId}</strong> → Destino:{" "}
                            <strong>{trf.destinationWarehouseId}</strong>
                          </p>
                          {line && (
                            <p className="font-mono text-slate-500">
                              SKU: {line.sku} · Enviadas: {line.quantityShipped} · Recibidas:{" "}
                              {line.quantityReceived} · Averiadas: {line.quantityDamaged}
                            </p>
                          )}
                        </div>
                        {remaining > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                try {
                                  await adminReceiveTransferAction({
                                    transferId: trf.id,
                                    quantityGood: remaining,
                                    quantityDamaged: 0,
                                  });
                                  await refreshSnapshot();
                                  showToast(
                                    "ok",
                                    `Transferencia ${trf.reference} recibida en ${trf.destinationWarehouseId}.`,
                                  );
                                } catch (e) {
                                  showToast("err", e instanceof Error ? e.message : "Error");
                                }
                              })
                            }
                            className="rounded-lg bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
                          >
                            ✓ Confirmar Recepción ({remaining} uds)
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              6. COMPRAS Y PROVEEDORES (PO-2026-XXXXXX)
             ================================================================ */}
          {section === "purchasing" && (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                {data.suppliers.map((sup) => (
                  <div
                    key={sup.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#192B46]">
                        {sup.code}
                      </span>
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                        Lead Time: {sup.leadTimeDays} días
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                      {sup.companyName}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600">
                      Contacto: {sup.contactPerson} · {sup.email} · {sup.telephone}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{sup.purchaseConditions}</p>
                    {data.suppliers.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          startTransition(async () => {
                            try {
                              await adminDeleteSupplierAction(sup.id);
                              await refreshSnapshot();
                              showToast("ok", `Proveedor ${sup.code} eliminado y auditado.`);
                            } catch (e) {
                              showToast("err", e instanceof Error ? e.message : "Error");
                            }
                          })
                        }
                        className="mt-3 rounded border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                      >
                        🗑 Eliminar Proveedor
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Crear Nuevo Proveedor CRUD */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Registrar Nuevo Proveedor Oficial (CRUD)
                </h3>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
                  <input
                    value={supCode}
                    onChange={(e) => setSupCode(e.target.value.toUpperCase())}
                    placeholder="Código (SUP-002)"
                    className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                  />
                  <input
                    value={supCompany}
                    onChange={(e) => setSupCompany(e.target.value)}
                    placeholder="Razón Social Proveedor *"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:col-span-2"
                  />
                  <input
                    value={supContact}
                    onChange={(e) => setSupContact(e.target.value)}
                    placeholder="Persona de Contacto"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    value={supEmail}
                    onChange={(e) => setSupEmail(e.target.value)}
                    placeholder="Correo Proveedor"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    value={supLeadDays}
                    onChange={(e) => setSupLeadDays(Number(e.target.value))}
                    placeholder="Lead Time (días)"
                    className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        try {
                          const created = await adminCreateSupplierAction({
                            code: supCode || `SUP-00${data.suppliers.length + 1}`,
                            companyName: supCompany,
                            contactPerson: supContact || "Departamento Comercial",
                            email: supEmail || "proveedores@sambapet.co",
                            telephone: supPhone,
                            city: supCity,
                            country: "Colombia",
                            leadTimeDays: supLeadDays,
                          });
                          setSupCode("");
                          setSupCompany("");
                          setSupContact("");
                          setSupEmail("");
                          await refreshSnapshot();
                          showToast("ok", `Proveedor ${created.companyName} (${created.code}) creado.`);
                        } catch (e) {
                          showToast("err", e instanceof Error ? e.message : "Error");
                        }
                      })
                    }
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    + Crear Proveedor
                  </button>
                </div>
              </div>

              {/* Crear Orden de Compra */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Emitir Nueva Orden de Compra a Proveedor (PO-2026-XXXXXX)
                </h3>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Proveedor</label>
                    <select
                      value={poSupplier}
                      onChange={(e) => setPoSupplier(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {data.suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.companyName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Bodega Destino
                    </label>
                    <select
                      value={poWarehouse}
                      onChange={(e) => setPoWarehouse(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {data.warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code} · {w.city}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">SKU</label>
                    <select
                      value={poVariant}
                      onChange={(e) => setPoVariant(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {allPhysicalVariants
                        .filter((v) => !v.isBundle)
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Cantidad / Costo Unit. COP
                    </label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="number"
                        value={poQty}
                        onChange={(e) => setPoQty(Number(e.target.value))}
                        className="w-20 rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs"
                      />
                      <input
                        type="number"
                        value={poCost}
                        onChange={(e) => setPoCost(Number(e.target.value))}
                        className="flex-1 rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            const po = await adminCreatePurchaseOrderAction({
                              supplierId: poSupplier,
                              warehouseId: poWarehouse,
                              variantId: poVariant,
                              quantityOrdered: poQty,
                              unitCost: poCost,
                              expectedDeliveryDate: "2026-11-28",
                            });
                            await refreshSnapshot();
                            showToast(
                              "ok",
                              `Orden de Compra ${po.reference} creada. Stock entrante (+${poQty}) actualizado.`,
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="w-full rounded-lg bg-[#192B46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#111E33]"
                    >
                      + Emitir Orden PO
                    </button>
                  </div>
                </div>
              </div>

              {/* Listado de Órdenes de Compra */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Órdenes de Compra y Recepción de Mercancía en Bodega
                </h3>
                <div className="mt-4 space-y-3">
                  {data.purchaseOrders.map((po) => {
                    const line = po.lines[0];
                    const pending = line
                      ? line.quantityOrdered - line.quantityReceived - line.quantityDamaged
                      : 0;
                    return (
                      <div
                        key={po.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-[#192B46]">
                            {po.reference}
                          </span>
                          <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 font-mono uppercase">
                            {po.status}
                          </span>
                          <span className="ml-2 font-mono font-bold text-slate-900">
                            Total: {cop(po.total)}
                          </span>
                          {line && (
                            <p className="mt-1 font-mono text-slate-600">
                              SKU: {line.sku} ({line.productTitle}) · Ordenadas:{" "}
                              {line.quantityOrdered} · Recibidas: {line.quantityReceived} · Bodega:{" "}
                              {po.warehouseId}
                            </p>
                          )}
                        </div>
                        {pending > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                try {
                                  await adminReceivePurchaseOrderAction({
                                    purchaseOrderId: po.id,
                                    quantityGood: pending,
                                    quantityDamaged: 0,
                                  });
                                  await refreshSnapshot();
                                  showToast(
                                    "ok",
                                    `Mercancía de ${po.reference} ingresada al stock disponible (+${pending} uds).`,
                                  );
                                } catch (e) {
                                  showToast("err", e instanceof Error ? e.message : "Error");
                                }
                              })
                            }
                            className="rounded-lg bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
                          >
                            ✓ Recibir Mercancía en Bodega (+{pending} uds)
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              7. CLIENTES, LEADS DEL FORMULARIO Y CLASIFICACIÓN POR NIVELES (PRO · NORMAL · INTERESADO)
             ================================================================ */}
          {section === "customers" && (() => {
            const getCustTier = (c: (typeof data.customers)[number]): "PRO" | "NORMAL" | "INTERESADO" => {
              if (c.tierOverride === "PRO" || c.tierOverride === "NORMAL" || c.tierOverride === "INTERESADO") {
                return c.tierOverride;
              }
              if ((c.totalOrders ?? 0) >= 2 || (c.totalSpentCop ?? 0) >= 300000) return "PRO";
              if ((c.totalOrders ?? 0) >= 1) return "NORMAL";
              return "INTERESADO";
            };
            const getCustOrigin = (c: (typeof data.customers)[number]) => {
              const hasForm =
                Boolean(c.leadFormDetails) ||
                c.tags.includes("FORMULARIO_WEB") ||
                c.tags.includes("B2B_PROVEEDOR") ||
                (c.internalNotes ?? "").includes("[B2B-");
              const hasBuy = (c.totalOrders ?? 0) > 0;
              if (hasBuy && hasForm) {
                return {
                  code: "COMPRADOR_Y_FORMULARIO" as const,
                  label: "🛒+📩 Compró y Envió Formulario",
                  badgeClass: "border-emerald-300 bg-emerald-100 text-emerald-950",
                };
              }
              if (hasBuy) {
                return {
                  code: "COMPRADOR_TIENDA" as const,
                  label: "🛒 Compró en Tienda",
                  badgeClass: "border-emerald-200 bg-[#FFF8F0] text-[#192B46]",
                };
              }
              if (hasForm) {
                return {
                  code: "FORMULARIO_WEB" as const,
                  label: "📩 Envió Formulario · Interesado",
                  badgeClass: "border-amber-300 bg-amber-50 text-amber-950",
                };
              }
              return {
                code: "MANUAL_ADMIN" as const,
                label: "👤 Registrado en CRM",
                badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
              };
            };

            const activeCustomers = data.customers.filter((c) => !c.archived);
            const archivedCustomers = data.customers.filter((c) => Boolean(c.archived));
            const displayedCustomers = showArchivedCustomers
              ? archivedCustomers
              : activeCustomers;

            const proCount = activeCustomers.filter((c) => getCustTier(c) === "PRO").length;
            const normalCount = activeCustomers.filter((c) => getCustTier(c) === "NORMAL").length;
            const interestedCount = activeCustomers.filter((c) => getCustTier(c) === "INTERESADO").length;

            return (
              <div className="space-y-6">
                {/* Tarjetas de Clasificación Automática y Manual por Niveles (PRO · NORMAL · INTERESADO) */}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <span className="text-xs font-bold text-slate-500">
                      Total Contactos en Base de Datos
                    </span>
                    <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
                      {data.customers.length}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Compradores de tienda + formularios recibidos
                    </p>
                  </div>

                  <div className="rounded-2xl border border-purple-300 bg-purple-50/60 p-4 shadow-xs">
                    <span className="text-xs font-bold text-purple-950">
                      👑 Nivel: Clientes PRO
                    </span>
                    <p className="mt-1 font-mono text-2xl font-bold text-purple-900">
                      {proCount}
                    </p>
                    <p className="mt-0.5 text-[11px] text-purple-800">
                      2+ compras, +$300.000 COP o promovidos a PRO
                    </p>
                  </div>

                  <div className="rounded-2xl border border-emerald-200 bg-[#FFF8F0]/70 p-4 shadow-xs">
                    <span className="text-xs font-bold text-[#192B46]">
                      ✓ Nivel: Clientes Normales
                    </span>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#192B46]">
                      {normalCount}
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-900">
                      Usuarios que ya compraron en la tienda
                    </p>
                  </div>

                  <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 shadow-xs">
                    <span className="text-xs font-bold text-amber-950">
                      📩 Nivel: Interesados (Formulario)
                    </span>
                    <p className="mt-1 font-mono text-2xl font-bold text-amber-900">
                      {interestedCount}
                    </p>
                    <p className="mt-0.5 text-[11px] text-amber-800">
                      Enviaron formulario web para ser contactados
                    </p>
                  </div>
                </div>

                {/* Formulario CRUD para Crear o Actualizar Cliente */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
                  <h3 className="text-sm font-bold text-slate-900">
                    Crear o Actualizar Ficha de Cliente / Interesado en CRM
                  </h3>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input
                      value={custFirst}
                      onChange={(e) => setCustFirst(e.target.value)}
                      placeholder="Nombre *"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      value={custLast}
                      onChange={(e) => setCustLast(e.target.value)}
                      placeholder="Apellidos *"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      value={custEmail}
                      onChange={(e) => setCustEmail(e.target.value)}
                      placeholder="Correo electrónico *"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value)}
                      placeholder="Teléfono / WhatsApp *"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <select
                      value={custDocType}
                      onChange={(e) =>
                        setCustDocType(e.target.value as "CC" | "NIT" | "CE" | "Pasaporte")
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value="CC">Cédula (CC)</option>
                      <option value="NIT">NIT Empresarial (B2B)</option>
                      <option value="CE">Cédula Extranjería (CE)</option>
                      <option value="Pasaporte">Pasaporte</option>
                    </select>
                    <input
                      value={custDocNum}
                      onChange={(e) => setCustDocNum(e.target.value)}
                      placeholder="Número de Documento / NIT *"
                      className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                    <input
                      value={custCity}
                      onChange={(e) => setCustCity(e.target.value)}
                      placeholder="Ciudad"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            const c = await adminUpsertCustomerAction({
                              firstName: custFirst,
                              lastName: custLast,
                              email: custEmail,
                              phone: custPhone,
                              documentType: custDocType,
                              documentNumber: custDocNum,
                              companyName: custCompany || undefined,
                              city: custCity,
                              department: "Cundinamarca",
                              addressLine1: custAddr || `Dirección en ${custCity}`,
                            });
                            setCustFirst("");
                            setCustLast("");
                            setCustEmail("");
                            setCustDocNum("");
                            await refreshSnapshot();
                            showToast(
                              "ok",
                              `Cliente ${c.firstName} ${c.lastName} guardado en CRM y PostgreSQL.`,
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="rounded-lg bg-[#192B46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#111E33]"
                    >
                      + Guardar Cliente en CRM
                    </button>
                  </div>
                </div>

                {/* Directorio de Clientes y Formularios Recibidos con Cambio de Nivel en 1 Clic */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Directorio de Clientes Compradores e Interesados del Formulario
                      </h3>
                      <p className="text-xs text-slate-500">
                        Los clientes <strong>nunca se eliminan de la base de datos PostgreSQL</strong>: si ocultas un contacto en el panel, puedes recuperarlo aquí mismo cuando lo necesites.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowArchivedCustomers((v) => !v)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                          showArchivedCustomers
                            ? "border-amber-500 bg-amber-100 text-amber-950"
                            : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {showArchivedCustomers
                          ? `← Volver a Clientes Activos (${activeCustomers.length})`
                          : `🗄️ Ver Ocultos / Recuperar de BD (${archivedCustomers.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadCsv(
                            "clientes-y-leads-samba-pet.csv",
                            [
                              "Nivel",
                              "Origen",
                              "Estado Panel",
                              "Nombre",
                              "Correo",
                              "Teléfono",
                              "Documento",
                              "Empresa",
                              "Pedidos",
                              "Total Gastado COP",
                              "Detalle Formulario",
                            ],
                            data.customers.map((c) => [
                              getCustTier(c),
                              getCustOrigin(c).label,
                              c.archived ? "OCULTO_EN_PANEL_CONSERVADO_EN_BD" : "ACTIVO",
                              `${c.firstName} ${c.lastName}`,
                              c.email,
                              c.phone,
                              `${c.documentType} ${c.documentNumber}`,
                              c.companyName ?? "",
                              c.totalOrders,
                              c.totalSpentCop,
                              c.internalNotes ?? "",
                            ]),
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        ↓ Exportar CRM CSV
                      </button>
                    </div>
                  </div>

                  {displayedCustomers.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-500">
                      {showArchivedCustomers
                        ? "No tienes clientes ocultos en este momento. Todos los clientes de la base de datos están visibles en la lista activa."
                        : "Aún no hay clientes o formularios activos en esta vista. Si ocultaste alguno, pulsa 'Ver Ocultos / Recuperar de BD' arriba para restaurarlo."}
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3.5">
                      {displayedCustomers.map((c) => {
                        const tier = getCustTier(c);
                        const origin = getCustOrigin(c);
                        const rawPhoneCandidate =
                          c.leadFormDetails?.phone ||
                          c.phone ||
                          c.addresses[0]?.phone ||
                          "";
                        const notePhoneMatch = (
                          `${c.internalNotes ?? ""} ${c.leadFormDetails?.message ?? ""}`
                        ).match(/(?:\+?57[\s-]*)?(3\d{2}[\s-]?\d{3}[\s-]?\d{4})/);
                        const candidateDigits = rawPhoneCandidate.replace(/\D/g, "");
                        const resolvedDigits =
                          candidateDigits.length >= 7
                            ? candidateDigits
                            : (notePhoneMatch?.[0] ?? "").replace(/\D/g, "");
                        const hasValidPhone = resolvedDigits.length >= 7;
                        const waNumber = resolvedDigits.startsWith("57")
                          ? resolvedDigits
                          : resolvedDigits.length === 10
                            ? `57${resolvedDigits}`
                            : resolvedDigits;
                        const isColombiaPhone =
                          waNumber.startsWith("57") ||
                          resolvedDigits.startsWith("3") ||
                          (c.addresses[0]?.country ?? "CO") === "CO" ||
                          (c.addresses[0]?.country ?? "").toLowerCase().includes("colombia");
                        const formattedPhoneDisplay = hasValidPhone
                          ? waNumber.startsWith("57") && waNumber.length === 12
                            ? `+57 ${waNumber.slice(2, 5)} ${waNumber.slice(5, 8)} ${waNumber.slice(8)}`
                            : rawPhoneCandidate
                          : "No registrado en envío anterior";

                        return (
                          <div
                            key={c.id}
                            className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-xs transition-colors hover:border-slate-300"
                          >
                            <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
                              <div className="space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  {/* Insignia de Nivel (PRO / NORMAL / INTERESADO) */}
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                                      tier === "PRO"
                                        ? "border-purple-400 bg-purple-100 text-purple-950"
                                        : tier === "NORMAL"
                                          ? "border-emerald-300 bg-[#192B46] text-white"
                                          : "border-amber-300 bg-amber-100 text-amber-950"
                                    }`}
                                  >
                                    {tier === "PRO"
                                      ? "👑 CLIENTE PRO"
                                      : tier === "NORMAL"
                                        ? "✓ CLIENTE NORMAL"
                                        : "📩 INTERESADO"}
                                  </span>

                                  {/* Insignia de Origen (Compró vs. Envió Formulario) */}
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${origin.badgeClass}`}
                                  >
                                    {origin.label}
                                  </span>

                                  {/* Indicador explícito de País Colombia */}
                                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-800">
                                    <span>{isColombiaPhone ? "🇨🇴" : "🌎"}</span>
                                    <span>{isColombiaPhone ? "Colombia (+57)" : "Internacional"}</span>
                                  </span>

                                  {c.tierOverride && (
                                    <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                                      Nivel manual
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-baseline gap-2">
                                  <h4 className="text-sm font-bold text-slate-900">
                                    {c.firstName} {c.lastName}
                                  </h4>
                                  {c.companyName && (
                                    <span className="rounded-lg bg-white px-2 py-0.5 font-semibold text-[#192B46]">
                                      🏢 {c.companyName}
                                    </span>
                                  )}
                                  <span className="font-mono text-[11px] text-slate-500">
                                    ({c.documentType} {c.documentNumber})
                                  </span>
                                </div>

                                {/* Bloque destacado con Teléfono / WhatsApp, País Colombia y Correo */}
                                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-700">
                                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFF8F0] px-2.5 py-1 font-mono text-xs font-extrabold text-[#192B46]">
                                    <span>📞 Teléfono / WhatsApp:</span>
                                    {hasValidPhone ? (
                                      <a href={`tel:+${waNumber}`} className="underline">
                                        {formattedPhoneDisplay}
                                      </a>
                                    ) : (
                                      <span className="text-amber-800">{formattedPhoneDisplay}</span>
                                    )}
                                    <span>· 🇨🇴 Colombia</span>
                                  </span>

                                  {!hasValidPhone && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCustFirst(c.firstName);
                                        setCustLast(c.lastName);
                                        setCustEmail(c.email);
                                        setCustCompany(c.companyName ?? "");
                                        setCustCity(c.addresses[0]?.city ?? "Bogotá D.C.");
                                        setCustDocNum(c.documentNumber);
                                        window.scrollTo({ top: 0, behavior: "smooth" });
                                      }}
                                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                                    >
                                      + Asignar teléfono arriba
                                    </button>
                                  )}

                                  <span className="px-1">
                                    ✉ <strong>{c.email}</strong>
                                  </span>
                                  <span className="px-1">
                                    📍 <strong>{c.addresses[0]?.city ?? "Colombia"}</strong> (Colombia)
                                  </span>
                                  <span className="px-1">
                                    🛍️ Pedidos: <strong className="font-mono text-slate-900">{c.totalOrders}</strong> · Total comprado:{" "}
                                    <strong className="font-mono text-[#192B46]">{cop(c.totalSpentCop)}</strong>
                                  </span>
                                </div>
                              </div>

                              {/* Controles de Cambio de Nivel (PRO · NORMAL · INTERESADO · AUTO) y Contacto Directo */}
                              <div className="flex flex-col items-start gap-2 lg:items-end">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[11px] font-bold text-slate-500">
                                    Cambiar nivel:
                                  </span>
                                  {(
                                    [
                                      { id: "PRO", label: "👑 PRO" },
                                      { id: "NORMAL", label: "✓ Normal" },
                                      { id: "INTERESADO", label: "📩 Interesado" },
                                      { id: "AUTO", label: "⚡ Auto" },
                                    ] as const
                                  ).map((btn) => {
                                    const isSelected =
                                      btn.id === "AUTO"
                                        ? !c.tierOverride
                                        : tier === btn.id && c.tierOverride === btn.id;
                                    return (
                                      <button
                                        key={btn.id}
                                        type="button"
                                        disabled={isPending}
                                        onClick={() =>
                                          startTransition(async () => {
                                            try {
                                              await adminUpdateCustomerTierAction({
                                                customerId: c.id,
                                                tier: btn.id,
                                              });
                                              await refreshSnapshot();
                                              showToast(
                                                "ok",
                                                `Nivel de ${c.firstName} actualizado a ${btn.label}.`,
                                              );
                                            } catch (e) {
                                              showToast(
                                                "err",
                                                e instanceof Error ? e.message : "Error",
                                              );
                                            }
                                          })
                                        }
                                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                          isSelected
                                            ? "border-[#192B46] bg-[#192B46] text-white"
                                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                                        }`}
                                      >
                                        {btn.label}
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {waNumber.length >= 10 && (
                                    <a
                                      href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                                        `Hola ${c.firstName}, te escribimos del equipo oficial de SAMBA PET S.A.S. respecto a tu pedido o cotización.`,
                                      )}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="rounded-lg bg-[#192B46] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#111E33]"
                                    >
                                      💬 Contactar WhatsApp
                                    </a>
                                  )}
                                  <a
                                    href={`mailto:${c.email}?subject=${encodeURIComponent(
                                      `Contacto Oficial Samba Pet — ${c.companyName || c.firstName}`,
                                    )}`}
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    ✉ Enviar Correo
                                  </a>
                                  {c.archived ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        startTransition(async () => {
                                          try {
                                            await adminRestoreCustomerAction(c.id);
                                            await refreshSnapshot();
                                            showToast(
                                              "ok",
                                              `Cliente ${c.firstName} (${c.email}) recuperado desde la base de datos PostgreSQL.`,
                                            );
                                          } catch (e) {
                                            showToast("err", e instanceof Error ? e.message : "Error");
                                          }
                                        })
                                      }
                                      className="rounded-lg bg-[#192B46] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#111E33]"
                                    >
                                      ↻ Recuperar de la Base de Datos
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        startTransition(async () => {
                                          try {
                                            await adminDeleteCustomerAction(c.id);
                                            await refreshSnapshot();
                                            showToast(
                                              "ok",
                                              `Contacto ${c.email} ocultado del panel (conservado en la base de datos PostgreSQL por si deseas recuperarlo).`,
                                            );
                                          } catch (e) {
                                            showToast("err", e instanceof Error ? e.message : "Error");
                                          }
                                        })
                                      }
                                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                                    >
                                      🙈 Ocultar en Panel (Conservar en BD)
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      startTransition(async () => {
                                        try {
                                          await adminUpdateCustomerPrivacySicAction({
                                            customerId: c.id,
                                            operation: c.marketingConsent
                                              ? "OPT_OUT_MARKETING"
                                              : "OPT_IN_MARKETING",
                                          });
                                          await refreshSnapshot();
                                          showToast(
                                            "ok",
                                            c.marketingConsent
                                              ? `${c.email} excluido de campañas comerciales (conserva acceso a sus pedidos).`
                                              : `Consentimiento comercial reactivado para ${c.email}.`,
                                          );
                                        } catch (e) {
                                          showToast("err", e instanceof Error ? e.message : "Error");
                                        }
                                      })
                                    }
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    {c.marketingConsent
                                      ? "🔕 Excluir de Campañas (Opt-Out)"
                                      : "🔔 Reactivar Campañas"}
                                  </button>
                                  {!c.sicAnonymizedAt && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        startTransition(async () => {
                                          try {
                                            await adminUpdateCustomerPrivacySicAction({
                                              customerId: c.id,
                                              operation: "SIC_SUPPRESSION_ANONYMIZE",
                                            });
                                            await refreshSnapshot();
                                            showToast(
                                              "ok",
                                              `Solicitud SIC Ley 1581 procesada: datos personales anonimizados y acta registrada en Auditoría.`,
                                            );
                                          } catch (e) {
                                            showToast("err", e instanceof Error ? e.message : "Error SIC");
                                          }
                                        })
                                      }
                                      className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100"
                                    >
                                      🛡️ Supresión SIC (Ley 1581)
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Información Completa Enviada en el Formulario Web (si aplica) */}
                            {(c.leadFormDetails || c.internalNotes) && (
                              <div className="mt-3 rounded-xl border border-amber-300/80 bg-amber-50/70 p-3 text-xs text-slate-800">
                                <p className="font-bold text-amber-950">
                                  📋 Información Completa Recibida del Formulario Web:
                                </p>
                                {c.leadFormDetails ? (
                                  <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                                    <div>
                                      <span className="text-[11px] text-slate-500">Radicado y Fecha:</span>{" "}
                                      <strong className="font-mono">{c.leadFormDetails.inquiryId}</strong> ·{" "}
                                      {new Date(c.leadFormDetails.submittedAt).toLocaleString("es-CO", { timeZone: "UTC" })}
                                    </div>
                                    <div>
                                      <span className="text-[11px] text-slate-500">Empresa / Negocio:</span>{" "}
                                      <strong>{c.leadFormDetails.company}</strong>
                                    </div>
                                    <div>
                                      <span className="text-[11px] text-slate-500">Teléfono / WhatsApp:</span>{" "}
                                      <strong>{c.leadFormDetails.phone}</strong>
                                    </div>
                                    <div>
                                      <span className="text-[11px] text-slate-500">Ciudad / Dpto:</span>{" "}
                                      <strong>{c.leadFormDetails.city}</strong>
                                    </div>
                                    <div>
                                      <span className="text-[11px] text-slate-500">Línea de Interés:</span>{" "}
                                      <strong>{c.leadFormDetails.productType}</strong>
                                    </div>
                                    <div>
                                      <span className="text-[11px] text-slate-500">Volumen Proyectado:</span>{" "}
                                      <strong>{c.leadFormDetails.volume}</strong>
                                    </div>
                                    <div className="sm:col-span-2 lg:col-span-3 rounded-lg bg-white/90 p-2.5">
                                      <span className="block text-[11px] font-bold text-slate-500">
                                        Mensaje y Referencias de la Cotización por Volumen:
                                      </span>
                                      <p className="mt-0.5 whitespace-pre-wrap text-slate-900">
                                        {c.leadFormDetails.message}
                                      </p>
                                      {c.leadFormDetails.quoteItems &&
                                        c.leadFormDetails.quoteItems.length > 0 && (
                                          <div className="mt-2.5 border-t border-slate-200 pt-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                              <span className="text-[11px] font-bold text-[#192B46]">
                                                📦 Detalle Cotizado ({c.leadFormDetails.appliedWholesaleTier ?? "Mayorista"}):
                                              </span>
                                              {c.leadFormDetails.convertedOrderNumber ? (
                                                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-900">
                                                  ✓ Convertida en Pedido {c.leadFormDetails.convertedOrderNumber}
                                                </span>
                                              ) : (
                                                <button
                                                  type="button"
                                                  disabled={isPending}
                                                  onClick={() =>
                                                    startTransition(async () => {
                                                      try {
                                                        const conv =
                                                          await convertWholesaleQuoteToOrderAction({
                                                            customerIdOrEmail: c.id,
                                                          });
                                                        if (!conv.ok) {
                                                          showToast("err", conv.error);
                                                        } else {
                                                          await refreshSnapshot();
                                                          showToast(
                                                            "ok",
                                                            `Cotización ${conv.inquiryId} convertida en Pedido Mayorista ${conv.order.orderNumber} ($${conv.order.total.toLocaleString("es-CO")} COP).`,
                                                          );
                                                        }
                                                      } catch (err) {
                                                        showToast(
                                                          "err",
                                                          err instanceof Error
                                                            ? err.message
                                                            : "Error convirtiendo cotización",
                                                        );
                                                      }
                                                    })
                                                  }
                                                  className="rounded-lg bg-[#B94417] px-3 py-1.5 text-[11px] font-bold text-white shadow-2xs hover:bg-[#963510]"
                                                >
                                                  ⚡ Convertir Cotización en Pedido Mayorista
                                                </button>
                                              )}
                                            </div>
                                            <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-slate-700">
                                              {c.leadFormDetails.quoteItems.map((qi) => (
                                                <li key={qi.sku}>
                                                  • {qi.quantity}× [{qi.sku}] {qi.variantTitle} ({qi.totalBaseUnits} uds base) ={" "}
                                                  <strong>{cop(qi.lineTotalCop)}</strong>
                                                </li>
                                              ))}
                                            </ul>
                                          </div>
                                        )}
                                    </div>
                                  </div>
                                ) : (
                                  <p className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-slate-700">
                                    {c.internalNotes}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ================================================================
              8. ENVÍOS Y LOGÍSTICA PREMIUM (/admin/shipping · SHP-2026-XXXXXX)
             ================================================================ */}
          {section === "shipping" && (
            <div className="space-y-6">
              {/* KPIs Logísticos */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <span className="text-[11px] text-slate-500">Total Envíos</span>
                  <p className="mt-1 text-xl font-bold">{data.shipments.length}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <span className="text-[11px] text-slate-500">Pendientes Despacho</span>
                  <p className="mt-1 text-xl font-bold text-amber-600">
                    {data.orders.filter((o) => o.fulfillmentStatus === "unfulfilled" && o.status !== "cancelled").length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <span className="text-[11px] text-slate-500">En Tránsito / Reparto</span>
                  <p className="mt-1 text-xl font-bold text-blue-600">
                    {
                      data.shipments.filter(
                        (s) =>
                          s.status === "IN_TRANSIT" ||
                          s.status === "OUT_FOR_DELIVERY" ||
                          s.status === "SORTING_FACILITY",
                      ).length
                    }
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <span className="text-[11px] text-slate-500">Entregados</span>
                  <p className="mt-1 text-xl font-bold text-emerald-600">
                    {data.shipments.filter((s) => s.status === "DELIVERED").length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <span className="text-[11px] text-slate-500">Novedades / Retrasos</span>
                  <p className="mt-1 text-xl font-bold text-red-600">
                    {
                      data.shipments.filter(
                        (s) =>
                          s.status === "DELAYED" ||
                          s.status === "DELIVERY_EXCEPTION" ||
                          s.status === "INCORRECT_ADDRESS",
                      ).length
                    }
                  </p>
                </div>
              </div>

              {/* Crear Nuevo Envío y Rótulo */}
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h3 className="text-sm font-bold text-slate-900">
                    1. Generar Despacho y Asignar Guía de Transportadora (SHP-2026-XXXXXX)
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Descuenta el stock comprometido de la bodega asignada y genera el rótulo logístico 10x15cm.
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Pedido a Despachar
                      </label>
                      <select
                        value={shpOrderId}
                        onChange={(e) => setShpOrderId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      >
                        {data.orders
                          .filter((o) => o.status !== "cancelled")
                          .map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.orderNumber} — {o.customerName} ({o.shippingAddress.city}) [
                              {o.fulfillmentStatus.toUpperCase()}]
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Transportadora
                      </label>
                      <select
                        value={shpCarrier}
                        onChange={(e) =>
                          setShpCarrier(e.target.value as typeof shpCarrier)
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      >
                        <option value="COORDINADORA">Coordinadora Mercantil</option>
                        <option value="ENVIA">Envia Colvanes</option>
                        <option value="SERVIENTREGA">Servientrega</option>
                        <option value="INTERRAPIDISIMO">Inter Rapidísimo</option>
                        <option value="MANUAL">Flota Propia / Manual</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Número de Guía Real (Suministrado por Transportadora)
                      </label>
                      <input
                        value={shpTrackingNum}
                        onChange={(e) => setShpTrackingNum(e.target.value)}
                        placeholder="Ej. 739201889012"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Fecha Estimada de Entrega
                      </label>
                      <input
                        type="date"
                        value={shpEstDate}
                        onChange={(e) => setShpEstDate(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={isPending || !shpOrderId}
                        onClick={() =>
                          startTransition(async () => {
                            try {
                              const created = await adminCreateShipmentAction({
                                orderId: shpOrderId,
                                carrierCode: shpCarrier,
                                trackingNumber: shpTrackingNum || undefined,
                                estimatedDeliveryAt: shpEstDate
                                  ? new Date(shpEstDate).toISOString()
                                  : undefined,
                              });
                              setShpTrackingNum("");
                              setSelectedShipmentId(created.id);
                              await refreshSnapshot();
                              showToast(
                                "ok",
                                `Envío ${created.shipmentReference} creado y reflejado en /rastrear.`,
                              );
                            } catch (e) {
                              showToast("err", e instanceof Error ? e.message : "Error");
                            }
                          })
                        }
                        className="w-full rounded-lg bg-[#192B46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#111E33]"
                      >
                        + Crear Despacho y Guía
                      </button>
                    </div>
                  </div>
                </div>

                {/* Registrar Evento de Seguimiento en Tiempo Real */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h3 className="text-sm font-bold text-slate-900">
                    2. Registrar Evento de Seguimiento / Novedad Logística
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Actualiza la línea de tiempo del envío con protección contra duplicados y ordenamiento cronológico.
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Envío (SHP)
                      </label>
                      <select
                        value={selectedShipmentId}
                        onChange={(e) => setSelectedShipmentId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      >
                        {data.shipments.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.shipmentReference} ({s.orderNumber} · {s.carrierName})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Nuevo Estado Normalizado
                      </label>
                      <select
                        value={evtStatus}
                        onChange={(e) => setEvtStatus(e.target.value as ShipmentStatus)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      >
                        {Object.entries(SHIPMENT_STATUS_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Título del Evento
                      </label>
                      <input
                        value={evtTitle}
                        onChange={(e) => setEvtTitle(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Ciudad Reportada
                      </label>
                      <input
                        value={evtCity}
                        onChange={(e) => setEvtCity(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Descripción Detallada
                      </label>
                      <input
                        value={evtDesc}
                        onChange={(e) => setEvtDesc(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        disabled={isPending || !selectedShipmentId}
                        onClick={() =>
                          startTransition(async () => {
                            try {
                              await adminAppendTrackingEventAction({
                                shipmentId: selectedShipmentId,
                                normalizedStatus: evtStatus,
                                title: evtTitle,
                                description: evtDesc,
                                locationCity: evtCity,
                              });
                              await refreshSnapshot();
                              showToast(
                                "ok",
                                "Evento registrado y transmitido en tiempo real a /rastrear.",
                              );
                            } catch (e) {
                              showToast("err", e instanceof Error ? e.message : "Error");
                            }
                          })
                        }
                        className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        + Publicar Evento de Rastreo
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tabla Maestra de Envíos */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Tabla Operativa de Envíos, Guías y Rótulos
                </h3>
                <div className="mt-4 space-y-4">
                  {data.shipments.map((shp) => (
                    <div
                      key={shp.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#192B46]">
                              {shp.shipmentReference}
                            </span>
                            <span className="font-mono font-semibold text-slate-700">
                              Pedido: {shp.orderNumber}
                            </span>
                            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-semibold text-blue-900">
                              {SHIPMENT_STATUS_LABELS[shp.status] ?? shp.status}
                            </span>
                            <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[10px]">
                              Sincronización: {shp.syncStatus}
                            </span>
                          </div>
                          <p className="mt-1.5 text-slate-700">
                            Destinatario: <strong>{shp.customerName}</strong> · Destino:{" "}
                            <strong>
                              {shp.destinationCity} ({shp.destinationDepartment})
                            </strong>{" "}
                            · Origen: {shp.warehouseName}
                          </p>
                          <p className="mt-1 font-mono text-slate-600">
                            Transportadora: <strong>{shp.carrierName}</strong> · Guía:{" "}
                            <strong>{shp.trackingNumber ?? "Pendiente"}</strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {shp.shippingLabelUrl && (
                            <a
                              href={shp.shippingLabelUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                            >
                              🖨 Imprimir Rótulo (10x15)
                            </a>
                          )}
                          {shp.trackingUrl && shp.trackingNumber && (
                            <a
                              href={shp.trackingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Portal {shp.carrierName} ↗
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              9. DEVOLUCIONES, GARANTÍAS E INSPECCIÓN SANITARIA (RMA-2026-XXXXXX)
             ================================================================ */}
          {section === "returns" && (
            <div className="space-y-6">
              {/* Registrar Nueva Solicitud de Devolución / Garantía (RMA) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Registrar Nueva Solicitud de Devolución o Garantía (RMA-2026-XXXXXX)
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Crea una orden RMA asociada a un pedido real para realizar su inspección sanitaria y decidir si reingresa a stock disponible o pasa a cuarentena/dañados.
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Pedido Asociado
                    </label>
                    <select
                      value={rmaOrderId}
                      onChange={(e) => setRmaOrderId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value="">Selecciona un pedido...</option>
                      {data.orders.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.orderNumber} — {o.customerName} ({o.items[0]?.productTitle ?? "Artículo"})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Tipo de Resolución
                    </label>
                    <select
                      value={rmaResolution}
                      onChange={(e) =>
                        setRmaResolution(
                          e.target.value as "REFUND" | "PARTIAL_REFUND" | "EXCHANGE",
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value="EXCHANGE">Cambio por Garantía</option>
                      <option value="REFUND">Reembolso Total</option>
                      <option value="PARTIAL_REFUND">Reembolso Parcial</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Cantidad / Motivo
                    </label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="number"
                        min={1}
                        value={rmaQty}
                        onChange={(e) => setRmaQty(Number(e.target.value))}
                        className="w-16 rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs"
                      />
                      <input
                        value={rmaReason}
                        onChange={(e) => setRmaReason(e.target.value)}
                        placeholder="Motivo de devolución"
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={isPending || !rmaOrderId}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            const ord = data.orders.find((o) => o.id === rmaOrderId);
                            const firstItem = ord?.items[0];
                            if (!ord || !firstItem) {
                              showToast("err", "Selecciona un pedido válido con artículos.");
                              return;
                            }
                            const created = await adminCreateReturnAction({
                              orderId: ord.id,
                              orderItemId: firstItem.id,
                              quantityRequested: rmaQty,
                              reason: rmaReason,
                              resolutionType: rmaResolution,
                            });
                            await refreshSnapshot();
                            showToast(
                              "ok",
                              `Solicitud ${created.rmaReference} creada para el pedido ${ord.orderNumber}.`,
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="w-full rounded-lg bg-[#192B46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#111E33] disabled:opacity-50"
                    >
                      + Crear Solicitud RMA
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Gestión de Devoluciones (RMA), Inspección Sanitaria y Reglas de Reintegro
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Regla estricta de inocuidad Samba Pet: los empaques abiertos o productos dañados jamás regresan al stock disponible para la venta; se envían a cuarentena/dañados.
                </p>

                {data.returns.length === 0 ? (
                  <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                    No hay solicitudes de devolución (RMA) pendientes ni históricas en este momento.
                  </div>
                ) : (
                  <div className="mt-5 space-y-4">
                    {data.returns.map((rma) => (
                  <div
                    key={rma.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <span className="font-mono text-sm font-bold text-[#192B46]">
                          {rma.rmaReference}
                        </span>
                        <span className="ml-2 font-mono font-semibold">
                          Pedido: {rma.orderNumber}
                        </span>
                        <span className="ml-2 rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold uppercase text-amber-900">
                          {rma.status}
                        </span>
                        <p className="mt-1.5 text-slate-700">
                          Cliente: <strong>{rma.customerName}</strong> ({rma.customerEmail})
                        </p>
                        <p className="mt-0.5 text-slate-600">Motivo: {rma.reason}</p>
                        {rma.items[0] && (
                          <p className="mt-1 font-mono text-slate-600">
                            Artículo: {rma.items[0].quantityRequested}x [{rma.items[0].sku}]{" "}
                            {rma.items[0].productTitle} · Condición: {rma.items[0].condition} ·
                            Decisión: {rma.items[0].restockDecision}
                          </p>
                        )}
                      </div>

                      {rma.status !== "completed" && rma.status !== "rejected" && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                try {
                                  await adminInspectReturnAction({
                                    returnId: rma.id,
                                    decision: "APPROVE_AND_COMPLETE",
                                    condition: "SEALED_NEW",
                                    restockDecision: "RESTOCK_AVAILABLE",
                                    refundAmountCop: rma.items[0]?.unitPrice ?? 0,
                                    inspectionNotes:
                                      "Sello termoencogible intacto verificado. Reintegrado a stock disponible.",
                                  });
                                  await refreshSnapshot();
                                  showToast(
                                    "ok",
                                    `${rma.rmaReference} aprobado: Unidad sellada reintegrada a Disponible.`,
                                  );
                                } catch (e) {
                                  showToast("err", e instanceof Error ? e.message : "Error");
                                }
                              })
                            }
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                          >
                            ✓ Aprobar (Sellado Nuevo → Stock Disponible)
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                try {
                                  await adminInspectReturnAction({
                                    returnId: rma.id,
                                    decision: "APPROVE_AND_COMPLETE",
                                    condition: "DAMAGED",
                                    restockDecision: "QUARANTINE_DAMAGED",
                                    refundAmountCop: rma.items[0]?.unitPrice ?? 0,
                                    inspectionNotes:
                                      "Empaque averiado en transporte. Enviado a cuarentena de dañados (No disponible).",
                                  });
                                  await refreshSnapshot();
                                  showToast(
                                    "ok",
                                    `${rma.rmaReference} procesado: Clasificado en Stock Dañado (No Disponible).`,
                                  );
                                } catch (e) {
                                  showToast("err", e instanceof Error ? e.message : "Error");
                                }
                              })
                            }
                            className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                          >
                            ⚠ Aprobar Garantía (Dañado → Cuarentena)
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
              10. MOTOR DE DESCUENTOS Y PROMOCIONES
             ================================================================ */}
          {section === "discounts" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Crear Nuevo Código de Descuento Validado por Backend
                </h3>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Código *</label>
                    <input
                      value={discCode}
                      onChange={(e) => setDiscCode(e.target.value.toUpperCase())}
                      placeholder="Ej. PURA2026"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Título *</label>
                    <input
                      value={discTitle}
                      onChange={(e) => setDiscTitle(e.target.value)}
                      placeholder="15% Campaña Agua Pura"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Tipo</label>
                    <select
                      value={discType}
                      onChange={(e) =>
                        setDiscType(
                          e.target.value as "PERCENTAGE" | "FIXED_AMOUNT" | "WHOLESALE",
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value="PERCENTAGE">Porcentaje (%)</option>
                      <option value="FIXED_AMOUNT">Monto Fijo (COP)</option>
                      <option value="WHOLESALE">Mayorista B2B / HORECA (%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Valor / Compra Mínima COP
                    </label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="number"
                        value={discValue}
                        onChange={(e) => setDiscValue(Number(e.target.value))}
                        className="w-20 rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs"
                      />
                      <input
                        type="number"
                        value={discMinCop}
                        onChange={(e) => setDiscMinCop(Number(e.target.value))}
                        className="flex-1 rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            const d = await adminCreateDiscountAction({
                              code: discCode,
                              title: discTitle || `Descuento ${discCode}`,
                              description: `Promoción activa en checkout Samba Pet Colombia`,
                              type: discType,
                              value: discValue,
                              minPurchaseAmountCop: discMinCop,
                            });
                            setDiscCode("");
                            setDiscTitle("");
                            await refreshSnapshot();
                            showToast("ok", `Código ${d.code} activado para el checkout.`);
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="w-full rounded-lg bg-[#192B46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#111E33]"
                    >
                      + Crear Descuento
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {data.discounts.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-[#192B46]">
                        {d.code}
                      </span>
                      <span className="text-xs font-semibold text-emerald-700">
                        Usos: {d.usageCount} {d.usageLimit ? `/ ${d.usageLimit}` : ""}
                      </span>
                    </div>
                    <h4 className="mt-2.5 text-sm font-bold text-slate-900">{d.title}</h4>
                    <p className="mt-1 text-xs text-slate-500">{d.description}</p>
                    <p className="mt-2 font-mono text-xs font-semibold text-slate-800">
                      Valor:{" "}
                      {d.type === "FIXED_AMOUNT" ? cop(d.value) : `${d.value}% OFF`} · Mínimo:{" "}
                      {cop(d.minPurchaseAmountCop)}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            await adminDeleteDiscountAction(d.id);
                            await refreshSnapshot();
                            showToast("ok", `Descuento ${d.code} eliminado y auditado.`);
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="mt-3 rounded border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                    >
                      🗑 Eliminar Descuento
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ================================================================
              11. ANALÍTICA FINANCIERA, EMBUDO E-COMMERCE Y MARKETING (BOGOTÁ)
             ================================================================ */}
          {section === "analytics" && (
            <div className="space-y-6">
              {/* Separación Financiera Estricta: Vendido Confirmado vs. Dinero Cobrado vs. Contraentrega Pendiente */}
              {data.marketingAnalytics && (
                <div className="rounded-2xl border border-emerald-800/20 bg-white p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                    <div>
                      <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#192B46]">
                        ZONA HORARIA: AMERICA/BOGOTA (UTC-05:00) · SIN PII
                      </span>
                      <h3 className="mt-1 text-base font-extrabold text-slate-900">
                        Gráficas de Ventas por Día, Embudo de la Tienda, Canales UTM y Clics Externos
                      </h3>
                      <p className="text-xs text-slate-500">
                        {data.marketingAnalytics.storeFunnel.measurementActiveSince
                          ? `Medición activa desde: ${new Date(
                              data.marketingAnalytics.storeFunnel.measurementActiveSince,
                            ).toLocaleString("es-CO", { timeZone: "America/Bogota" })}`
                          : "Sin datos en este periodo"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <label className="font-semibold text-slate-600">
                        Desde:
                        <input
                          type="date"
                          value={analyticsDateFrom}
                          onChange={(e) => setAnalyticsDateFrom(e.target.value)}
                          className="ml-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                        />
                      </label>
                      <label className="font-semibold text-slate-600">
                        Hasta:
                        <input
                          type="date"
                          value={analyticsDateTo}
                          onChange={(e) => setAnalyticsDateTo(e.target.value)}
                          className="ml-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                        />
                      </label>
                      {(analyticsDateFrom || analyticsDateTo) && (
                        <button
                          type="button"
                          onClick={() => {
                            setAnalyticsDateFrom("");
                            setAnalyticsDateTo("");
                          }}
                          className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700"
                        >
                          Limpiar fechas
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 3 Tarjetas de Separación Contable: Vendido vs Cobrado vs Contraentrega Pendiente */}
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                      <span className="text-[11px] font-bold uppercase text-emerald-900">
                        1. Ventas Confirmadas (Pedidos)
                      </span>
                      <p className="mt-1 text-xl font-black text-emerald-950">
                        {cop(data.marketingAnalytics.revenueSummary.totalConfirmedSalesCop)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-emerald-800">
                        Pagos en línea aprobados + COD confirmados para despacho
                      </p>
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4">
                      <span className="text-[11px] font-bold uppercase text-sky-900">
                        2. Dinero Realmente Cobrado Hoy
                      </span>
                      <p className="mt-1 text-xl font-black text-sky-950">
                        {cop(data.marketingAnalytics.revenueSummary.totalCollectedMoneyCop)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-sky-800">
                        Recaudado en pasarela / banco / anticipos flete
                      </p>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                      <span className="text-[11px] font-bold uppercase text-amber-900">
                        3. Contraentrega Pendiente de Recaudo
                      </span>
                      <p className="mt-1 text-xl font-black text-amber-950">
                        {cop(data.marketingAnalytics.revenueSummary.totalPendingCodCollectionCop)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-800">
                        Saldo pendiente por cobrar al entregar en destino
                      </p>
                    </div>
                  </div>

                  {/* Vista 1 & 2: Embudo de la Tienda + Ventas por Día en Hora de Bogotá */}
                  <div className="mt-5 grid gap-5 lg:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        📊 Vista 2 · Embudo de Conversión de la Tienda (Sesiones Seudónimas)
                      </h4>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Sesiones medidas: <strong>{data.marketingAnalytics.storeFunnel.measuredSessionsCount}</strong> · Conversión Web General:{" "}
                        <strong className="text-[#192B46]">
                          {data.marketingAnalytics.storeFunnel.overallWebConversionRatePercent}%
                        </strong>
                      </p>
                      <div className="mt-3 space-y-2.5 text-xs">
                        {[
                          {
                            step: "1. Vista de Ficha de Producto",
                            count: data.marketingAnalytics.storeFunnel.productViewSessions,
                            pct: 100,
                          },
                          {
                            step: "2. Adición al Carrito",
                            count: data.marketingAnalytics.storeFunnel.addToCartSessions,
                            pct: data.marketingAnalytics.storeFunnel.viewToCartRatePercent,
                          },
                          {
                            step: "3. Inicio de Pago (Checkout)",
                            count: data.marketingAnalytics.storeFunnel.beginCheckoutSessions,
                            pct: data.marketingAnalytics.storeFunnel.cartToCheckoutRatePercent,
                          },
                          {
                            step: "4. Pedido Confirmado",
                            count: data.marketingAnalytics.storeFunnel.confirmedOrderSessions,
                            pct: data.marketingAnalytics.storeFunnel.checkoutToOrderRatePercent,
                          },
                        ].map((st) => (
                          <div key={st.step} className="rounded-lg border border-slate-200 bg-white p-2.5">
                            <div className="flex items-center justify-between font-bold text-slate-800">
                              <span>{st.step}</span>
                              <span className="font-mono">
                                {st.count} sesiones ({st.pct}%)
                              </span>
                            </div>
                            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-[#192B46]"
                                style={{ width: `${Math.min(100, Math.max(4, st.pct))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        📅 Vista 1 · Ventas por Día (Hora de Bogotá)
                      </h4>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {data.effectiveAccess?.canViewProfitAndMargin
                          ? "Mostrando pedidos, unidades, ventas, costos y rentabilidad para Super Admin / Admin Pro."
                          : "Vista con restricción de campo: costos y márgenes ocultos para tu puesto."}
                      </p>
                      <div className="mt-3 max-h-56 overflow-x-auto overflow-y-auto">
                        <table className="w-full text-left text-[11px]">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th className="pb-1.5">Fecha (Bogotá)</th>
                              <th className="pb-1.5 text-right">Pedidos</th>
                              <th className="pb-1.5 text-right">Uds</th>
                              <th className="pb-1.5 text-right">Confirmado</th>
                              <th className="pb-1.5 text-right">Cobrado</th>
                              {data.effectiveAccess?.canViewProfitAndMargin && (
                                <th className="pb-1.5 text-right">Rentabilidad</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/60">
                            {data.marketingAnalytics.dailySales
                              .filter((d) => {
                                if (analyticsDateFrom && d.dateBogota < analyticsDateFrom)
                                  return false;
                                if (analyticsDateTo && d.dateBogota > analyticsDateTo)
                                  return false;
                                return true;
                              })
                              .map((d) => (
                                <tr key={d.dateBogota}>
                                  <td className="py-1.5 font-mono font-bold">{d.dateBogota}</td>
                                  <td className="py-1.5 text-right font-mono">{d.ordersCount}</td>
                                  <td className="py-1.5 text-right font-mono">{d.unitsSold}</td>
                                  <td className="py-1.5 text-right font-mono font-bold">
                                    {cop(d.confirmedSalesCop)}
                                  </td>
                                  <td className="py-1.5 text-right font-mono text-sky-800">
                                    {cop(d.collectedMoneyCop)}
                                  </td>
                                  {data.effectiveAccess?.canViewProfitAndMargin && (
                                    <td className="py-1.5 text-right font-mono font-bold text-emerald-700">
                                      {d.grossProfitCop !== null ? cop(d.grossProfitCop) : "—"}
                                    </td>
                                  )}
                                </tr>
                              ))}
                            {data.marketingAnalytics.dailySales.length === 0 && (
                              <tr>
                                <td colSpan={6} className="py-4 text-center text-slate-500">
                                  Sin ventas confirmadas en el rango seleccionado.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* Vista 3 & 4: Canales y Campañas UTM + Clics en WhatsApp y Mercado Libre */}
                  <div className="mt-5 grid gap-5 lg:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        📣 Vista 3 · Canales y Campañas (Atribución UTM + &quot;Sin atribución&quot;)
                      </h4>
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-[11px]">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th className="pb-1.5">Fuente / Canal</th>
                              <th className="pb-1.5">Campaña</th>
                              <th className="pb-1.5 text-right">Visitas</th>
                              <th className="pb-1.5 text-right">Pedidos</th>
                              <th className="pb-1.5 text-right">Ventas Confirmadas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/60">
                            {data.marketingAnalytics.channelsAndCampaigns.map((ch) => (
                              <tr key={ch.channelKey}>
                                <td className="py-1.5 font-bold text-slate-900">{ch.source}</td>
                                <td className="py-1.5 text-slate-600">{ch.campaign}</td>
                                <td className="py-1.5 text-right font-mono">{ch.visitsCount}</td>
                                <td className="py-1.5 text-right font-mono font-bold">
                                  {ch.ordersCount}
                                </td>
                                <td className="py-1.5 text-right font-mono font-bold text-emerald-800">
                                  {cop(ch.confirmedSalesCop)}
                                </td>
                              </tr>
                            ))}
                            {data.marketingAnalytics.channelsAndCampaigns.length === 0 && (
                              <tr>
                                <td colSpan={5} className="py-4 text-center text-slate-500">
                                  Sin tráfico ni pedidos atribuidos aún.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        💬 Vista 4 · Clics en WhatsApp y Mercado Libre vs. Pedidos Vinculados
                      </h4>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Un clic externo por sí solo registra <strong>0 ventas</strong>. Las ventas externas solo se atribuyen cuando existe un pedido real confirmado vinculado.
                      </p>
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-[11px]">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th className="pb-1.5">Producto</th>
                              <th className="pb-1.5 text-right">Clics WA</th>
                              <th className="pb-1.5 text-right">Ventas WA</th>
                              <th className="pb-1.5 text-right">Clics ML</th>
                              <th className="pb-1.5 text-right">Ventas ML</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/60">
                            {data.marketingAnalytics.whatsappAndMercadoLibre.map((ext) => (
                              <tr key={ext.productHandle}>
                                <td className="py-1.5 font-semibold text-slate-900">
                                  {ext.productTitle}
                                </td>
                                <td className="py-1.5 text-right font-mono">{ext.whatsappClicks}</td>
                                <td className="py-1.5 text-right font-mono font-bold text-emerald-800">
                                  {ext.whatsappConfirmedOrders} ({cop(ext.whatsappSalesCop)})
                                </td>
                                <td className="py-1.5 text-right font-mono">
                                  {ext.mercadoLibreClicks}
                                </td>
                                <td className="py-1.5 text-right font-mono font-bold text-amber-800">
                                  {ext.mercadoLibreConfirmedOrders} ({cop(ext.mercadoLibreSalesCop)})
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Ventas Brutas</span>
                  <p className="mt-1 text-xl font-bold">{cop(data.analytics.grossSalesCop)}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Costo de Mercancía Vendida (COGS)</span>
                  <p className="mt-1 text-xl font-bold">{cop(data.analytics.totalCogsCop)}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Utilidad Bruta Real</span>
                  <p className="mt-1 text-xl font-bold text-emerald-700">
                    {cop(data.analytics.grossProfitCop)} ({data.analytics.grossMarginPercent}%)
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Unidades Vendidas</span>
                  <p className="mt-1 text-xl font-bold">{data.analytics.totalUnitsSold} uds</p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Rendimiento por SKU y Clasificación ABC de Inventario
                </h3>
                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-[640px] w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="pb-2">Clase ABC</th>
                        <th className="pb-2">SKU</th>
                        <th className="pb-2">Producto / Presentación</th>
                        <th className="pb-2 text-right">Unidades Vendidas</th>
                        <th className="pb-2 text-right">Ingresos (COP)</th>
                        <th className="pb-2 text-right">Costo (COGS)</th>
                        <th className="pb-2 text-right">Utilidad Bruta</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.analytics.salesBySku.map((row) => (
                        <tr key={row.sku}>
                          <td className="py-3">
                            <span
                              className={`rounded px-2 py-0.5 font-mono font-bold ${
                                row.abcClass === "A"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : row.abcClass === "B"
                                    ? "bg-blue-100 text-blue-900"
                                    : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              Clase {row.abcClass}
                            </span>
                          </td>
                          <td className="py-3 font-mono font-bold">{row.sku}</td>
                          <td className="py-3">{row.title}</td>
                          <td className="py-3 text-right font-mono font-bold">
                            {row.unitsSold}
                          </td>
                          <td className="py-3 text-right font-mono">{cop(row.revenueCop)}</td>
                          <td className="py-3 text-right font-mono text-slate-500">
                            {cop(row.costCop)}
                          </td>
                          <td className="py-3 text-right font-mono font-bold text-emerald-700">
                            {cop(row.profitCop)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              11B. MODERACIÓN E IMPORTACIÓN DE RESEÑAS AUTÉNTICAS DE CLIENTES
             ================================================================ */}
          {section === "reviews" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Moderación e Importación de Reseñas Auténticas (Filtros de Agua y Productos Ecológicos)
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      100% conectado en tiempo real con la tienda pública (<code>/resenas</code>, <code>/products</code> y fichas de producto). La insignia <strong>Compra verificada</strong> solo se otorga cuando existe una orden real pagada o entregada en el sistema.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            const res = await adminRestoreHistoricalReviewsAction();
                            await refreshSnapshot();
                            showToast(
                              "ok",
                              `Restauración completada (${res.restoredCount} reseñas históricas recuperadas · Total: ${res.totalReviews}).`,
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="rounded-lg border border-[#192B46] bg-[#FFF8F0] px-3.5 py-2 text-xs font-bold text-[#192B46] hover:bg-[#D1FAE5]"
                    >
                      ↻ Restaurar Reseñas Históricas Originales
                    </button>
                    <Link
                      href="/resenas"
                      target="_blank"
                      className="rounded-lg bg-[#192B46] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#111E33]"
                    >
                      Ver Página Pública /resenas ↗
                    </Link>
                  </div>
                </div>

                {/* KPIs de Reseñas Conectadas al Admin */}
                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] font-semibold text-slate-500">Total Reseñas en BD</span>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                      {(data.reviews ?? []).length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-[#FFF8F0] p-3">
                    <span className="text-[11px] font-semibold text-[#192B46]">Publicadas en Tienda</span>
                    <p className="mt-1 font-mono text-lg font-bold text-[#192B46]">
                      {(data.reviews ?? []).filter((r) => r.status === "PUBLISHED").length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] font-semibold text-slate-500">💧 Línea Filtros de Agua</span>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                      {(data.reviews ?? []).filter((r) => r.businessLine === "WATER_FILTERS").length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] font-semibold text-slate-500">🌱 Línea Desechables Ecológicos</span>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                      {(data.reviews ?? []).filter((r) => r.businessLine === "ECOLOGICAL_PRODUCTS").length}
                    </p>
                  </div>
                </div>

                {/* Formulario para Registrar / Importar Reseña Auténtica Suministrada por el Comercio */}
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-bold text-slate-800">
                    + Importar Reseña Auténtica de Cliente Real
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Producto Reseñado *
                      </label>
                      <select
                        value={revProductHandle}
                        onChange={(e) => setRevProductHandle(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        {data.products.map((p) => (
                          <option key={p.id} value={p.handle}>
                            [
                            {p.businessLine === "ECOLOGICAL_PRODUCTS"
                              ? "🌱 Ecológicos"
                              : "💧 Filtros"}
                            ] {p.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Presentación / Pack
                      </label>
                      <input
                        value={revVariantTitle}
                        onChange={(e) => setRevVariantTitle(e.target.value)}
                        placeholder="Ej. Pack x 50 Rollos"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Calificación (1 a 5 ★)
                      </label>
                      <select
                        value={revRating}
                        onChange={(e) => setRevRating(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        {[5, 4, 3, 2, 1].map((s) => (
                          <option key={s} value={s}>
                            {s} Estrellas ({s} ★)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Nombre Cliente *
                      </label>
                      <input
                        value={revCustomerName}
                        onChange={(e) => setRevCustomerName(e.target.value)}
                        placeholder="Ej. Marcela Restrepo"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Correo Cliente
                      </label>
                      <input
                        value={revCustomerEmail}
                        onChange={(e) => setRevCustomerEmail(e.target.value)}
                        placeholder="cliente@correo.com"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Ciudad
                      </label>
                      <input
                        value={revCity}
                        onChange={(e) => setRevCity(e.target.value)}
                        placeholder="Ej. Medellín"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        N° Orden (Para Compra Verificada)
                      </label>
                      <input
                        value={revOrderNumber}
                        onChange={(e) => setRevOrderNumber(e.target.value)}
                        placeholder="Ej. ORD-2026-1001"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Título de la Reseña *
                      </label>
                      <input
                        value={revTitle}
                        onChange={(e) => setRevTitle(e.target.value)}
                        placeholder="Ej. Bolsas resistentes y compostables"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        URL de Foto Real (Opcional)
                      </label>
                      <input
                        value={revPhotoUrl}
                        onChange={(e) => setRevPhotoUrl(e.target.value)}
                        placeholder="/images/resenas/foto1-resena.jpeg"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Texto de la Reseña *
                      </label>
                      <textarea
                        rows={2}
                        value={revComment}
                        onChange={(e) => setRevComment(e.target.value)}
                        placeholder="Comentario real del comprador sobre el producto..."
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            if (!revCustomerName.trim() || !revTitle.trim() || !revComment.trim()) {
                              showToast("err", "Completa nombre del cliente, título y comentario.");
                              return;
                            }
                            const imported = await adminImportReviewsAction({
                              reviews: [
                                {
                                  productIdOrHandle: revProductHandle,
                                  variantTitle: revVariantTitle.trim() || undefined,
                                  customerDisplayName: revCustomerName.trim(),
                                  customerEmail: revCustomerEmail.trim() || undefined,
                                  city: revCity.trim() || "Colombia",
                                  orderNumber: revOrderNumber.trim() || undefined,
                                  rating: revRating,
                                  title: revTitle.trim(),
                                  comment: revComment.trim(),
                                  photoUrl: revPhotoUrl.trim() || null,
                                },
                              ],
                            });
                            await refreshSnapshot();
                            setRevCustomerName("");
                            setRevTitle("");
                            setRevComment("");
                            setRevOrderNumber("");
                            setRevPhotoUrl("");
                            showToast(
                              "ok",
                              `Reseña importada y publicada (${
                                imported[0]?.verifiedPurchase
                                  ? "Compra verificada contra orden real"
                                  : "Sin orden verificada asociada"
                              }).`,
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="w-full rounded-lg bg-[#192B46] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#111E33] sm:w-auto"
                    >
                      + Importar y Publicar Reseña
                    </button>
                  </div>
                </div>

                {/* Tabla de Moderación de Reseñas (Paginada a las 25 más recientes para fluidez en móvil) */}
                <div className="mt-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Reseñas Registradas ({(data.reviews ?? []).length} en total)
                    </h4>
                    {(data.reviews ?? []).length > 25 && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                        Mostrando las 25 más recientes
                      </span>
                    )}
                  </div>
                  {(data.reviews ?? []).length === 0 ? (
                    <div className="mt-3 rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                      No hay reseñas registradas aún. Las reseñas enviadas por clientes reales o importadas arriba aparecerán aquí para moderación.
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {(data.reviews ?? []).slice(0, 25).map((rev) => (
                        <div
                          key={rev.id}
                          className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-xs"
                        >
                          <div className="max-w-2xl space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-amber-600">
                                {"★".repeat(rev.rating)} ({rev.rating}/5)
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  rev.businessLine === "ECOLOGICAL_PRODUCTS"
                                    ? "bg-emerald-100 text-emerald-900"
                                    : "bg-sky-100 text-sky-900"
                                }`}
                              >
                                {BUSINESS_LINE_LABELS[rev.businessLine]}
                              </span>
                              <span className="font-semibold text-slate-900">
                                {rev.productTitle}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  rev.status === "PUBLISHED"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : rev.status === "REJECTED"
                                      ? "bg-red-100 text-red-800"
                                      : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {rev.status}
                              </span>
                              {rev.verifiedPurchase ? (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-[#192B46]">
                                  ✓ Compra verificada ({rev.orderNumber})
                                </span>
                              ) : (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                                  Sin orden verificada
                                </span>
                              )}
                            </div>
                            <p className="font-bold text-slate-900">{rev.title}</p>
                            <p className="text-slate-600">{rev.comment}</p>
                            <p className="text-[11px] text-slate-400">
                              Por <strong>{rev.customerDisplayName}</strong> ({rev.customerEmail} · {rev.city}) ·{" "}
                              {new Date(rev.createdAt).toLocaleString("es-CO", { timeZone: "UTC" })}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {rev.status !== "PUBLISHED" && (
                              <button
                                type="button"
                                onClick={() =>
                                  startTransition(async () => {
                                    try {
                                      await adminModerateReviewAction({
                                        reviewId: rev.id,
                                        action: "PUBLISHED",
                                      });
                                      await refreshSnapshot();
                                      showToast("ok", "Reseña publicada.");
                                    } catch (e) {
                                      showToast("err", e instanceof Error ? e.message : "Error");
                                    }
                                  })
                                }
                                className="rounded bg-[#192B46] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#111E33]"
                              >
                                Publicar
                              </button>
                            )}
                            {rev.status !== "REJECTED" && (
                              <button
                                type="button"
                                onClick={() =>
                                  startTransition(async () => {
                                    try {
                                      await adminModerateReviewAction({
                                        reviewId: rev.id,
                                        action: "REJECTED",
                                      });
                                      await refreshSnapshot();
                                      showToast("ok", "Reseña rechazada.");
                                    } catch (e) {
                                      showToast("err", e instanceof Error ? e.message : "Error");
                                    }
                                  })
                                }
                                className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                              >
                                Ocultar / Rechazar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                startTransition(async () => {
                                  try {
                                    await adminModerateReviewAction({
                                      reviewId: rev.id,
                                      action: "DELETE",
                                    });
                                    await refreshSnapshot();
                                    showToast("ok", "Reseña eliminada.");
                                  } catch (e) {
                                    showToast("err", e instanceof Error ? e.message : "Error");
                                  }
                                })
                              }
                              className="rounded border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
                            >
                              Eliminar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              12. SEGURIDAD, RBAC Y AUDITORÍA DE OPERACIONES
             ================================================================ */}
          {section === "settings" && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Eventos Auditados</span>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {data.auditLogs.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Intentos Fallidos de Login</span>
                  <p className="mt-1 text-2xl font-bold text-red-600">
                    {data.auditLogs.filter((l) => l.action === "ADMIN_LOGIN_FAILED").length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Movimientos de Inventario</span>
                  <p className="mt-1 text-2xl font-bold text-[#192B46]">
                    {data.inventoryMovements.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="text-xs text-slate-500">Fallos de Firma Webhook</span>
                  <p className="mt-1 text-2xl font-bold text-red-700">
                    {data.analytics.paymentStats.failedWebhooksCount}
                  </p>
                </div>
              </div>

              {/* Jerarquía Oficial de Propiedad y Administradores Designados */}
              <div className="rounded-2xl border border-emerald-800/20 bg-white p-6 shadow-xs">
                <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#192B46]">
                  👑 JERARQUÍA EJECUTIVA DESIGNADA · OWNER ÚNICO & ADMIN PRO
                </span>
                <h3 className="mt-1.5 text-sm font-extrabold text-slate-900">
                  Propiedad, Super Admin y Administradores Pro con Acceso Completo al Negocio
                </h3>
                <div className="mt-3 grid gap-3 md:grid-cols-3">
                  <div className="rounded-xl border border-emerald-700/30 bg-[#FFF8F0]/60 p-3.5 text-xs">
                    <span className="rounded bg-[#192B46] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      SUPER ADMIN · OWNER ÚNICO
                    </span>
                    <p className="mt-1.5 font-extrabold text-slate-900">
                      Propietario Principal · Cuenta Protegida
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Titular único y protegido en el servidor (<code className="font-mono">usr-super-admin</code>). Nadie puede revocarlo, suspenderlo, degradarlo ni crear otro OWNER.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                    <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      OWNER · GERENCIA Y OPERACIONES
                    </span>
                    <p className="mt-1.5 font-extrabold text-slate-900">
                      Gerencia y Operaciones · Cuentas Propietarias
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Permisos propietarios idénticos en todas las bodegas, ganancias brutas/netas, costos por SKU, márgenes, pasarelas, reembolsos y gestión de equipo/roles.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                    <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      ADMIN PRO · FINANZAS
                    </span>
                    <p className="mt-1.5 font-extrabold text-slate-900">
                      Dirección Financiera · Cuenta Ejecutiva Autorizada
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Autoridad ejecutiva y financiera corporativa (<code className="font-mono">finanzas@sambapet.co</code>) con autenticador TOTP individual y auditoría independiente.
                    </p>
                  </div>
                </div>
              </div>

              {/* Gestión de Cuentas de Personal Autorizado y Roles (RBAC) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Gestión de Cuentas de Personal Autorizado, Roles (RBAC) y Activación
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Tanto las cuentas <strong>Propietarias (OWNER · Dirección General, Gerencia y Operaciones)</strong> como <strong>Dirección Financiera (Admin Pro · ADMIN_PRO)</strong> pueden crear cuentas de personal, asignar puestos personalizados y activar/desactivar accesos. Las cuentas OWNER están protegidas en el servidor.
                    </p>
                  </div>
                  <span className="rounded-full bg-[#FFF8F0] px-3 py-1 font-mono text-xs font-bold text-[#192B46]">
                    {(data.staffAccounts ?? []).filter((s) => s.active).length} cuentas activas
                  </span>
                </div>

                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-bold text-slate-800">
                    + Crear o Actualizar Cuenta de Personal Autorizado
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Nombre Completo *
                      </label>
                      <input
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder="Ej. Camilo Torres"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Correo Corporativo *
                      </label>
                      <input
                        type="email"
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        placeholder="operador@sambapet.co"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Rol Base (RBAC) *
                      </label>
                      <select
                        value={staffRole}
                        onChange={(e) => setStaffRole(e.target.value as UserRole)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="ADMIN_PRO">ADMIN_PRO (Admin Pro · Acceso Total)</option>
                        <option value="ADMIN">ADMIN (Administrador Operativo)</option>
                        <option value="SALES_MANAGER">SALES_MANAGER (Ventas y Pedidos)</option>
                        <option value="INVENTORY_MANAGER">INVENTORY_MANAGER (Inventario y Compras)</option>
                        <option value="WAREHOUSE_OPERATOR">WAREHOUSE_OPERATOR (Bodega y Despachos)</option>
                        <option value="SUPPORT">SUPPORT (Soporte y RMA)</option>
                        <option value="MARKETING">MARKETING (Campañas y Conversión)</option>
                        <option value="VIEWER">VIEWER (Solo Lectura / Auditor)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Puesto Personalizado
                      </label>
                      <select
                        value={staffCustomRoleId}
                        onChange={(e) => setStaffCustomRoleId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="">Usar permisos del Rol Base</option>
                        {(data.customRoles ?? [])
                          .filter((cr) => !cr.archived)
                          .map((cr) => (
                            <option key={cr.id} value={cr.id}>
                              {cr.name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Bodega Asignada
                      </label>
                      <select
                        value={staffWarehouseId}
                        onChange={(e) => setStaffWarehouseId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="">Todas las bodegas</option>
                        {data.warehouses.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.code} — {w.city}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Contraseña de Acceso
                      </label>
                      <input
                        type="password"
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            await adminUpsertStaffAccountAction({
                              name: staffName,
                              email: staffEmail,
                              role: staffRole,
                              customRoleId: staffCustomRoleId || null,
                              assignedWarehouseId: staffWarehouseId || null,
                              password: staffPassword || undefined,
                              active: true,
                            });
                            await refreshSnapshot();
                            setStaffName("");
                            setStaffEmail("");
                            setStaffPassword("");
                            setStaffCustomRoleId("");
                            showToast("ok", "Cuenta de personal guardada y auditada.");
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="rounded-lg bg-[#192B46] px-4 py-2 text-xs font-bold text-white hover:bg-[#111E33]"
                    >
                      + Guardar Cuenta de Personal
                    </button>
                  </div>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-[620px] w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="pb-2">Nombre</th>
                        <th className="pb-2">Correo</th>
                        <th className="pb-2">Rol RBAC</th>
                        <th className="pb-2">Bodega</th>
                        <th className="pb-2">Estado</th>
                        <th className="pb-2 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.staffAccounts ?? []).map((stf) => (
                        <tr key={stf.id}>
                          <td className="py-2.5 font-semibold text-slate-900">{stf.name}</td>
                          <td className="py-2.5 font-mono text-[11px]">{stf.email}</td>
                          <td className="py-2.5">
                            <span className="rounded bg-[#FFF8F0] px-2 py-0.5 font-mono text-[10px] font-bold text-[#192B46]">
                              {stf.role}
                            </span>
                            {stf.customRoleId && (
                              <span className="ml-1.5 rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                                {stf.customRoleId}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 text-slate-500">
                            {stf.assignedWarehouseId ?? "Global"}
                          </td>
                          <td className="py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                stf.active
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {stf.active ? "ACTIVA" : "DESACTIVADA"}
                            </span>
                          </td>
                          <td className="py-2.5 text-right">
                            {stf.id !== "usr-super-admin" && (
                              <div className="inline-flex flex-wrap justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    startTransition(async () => {
                                      try {
                                        await adminToggleStaffAccountActiveAction({
                                          staffId: stf.id,
                                          active: !stf.active,
                                        });
                                        await refreshSnapshot();
                                        showToast(
                                          "ok",
                                          `Cuenta ${stf.email} ${!stf.active ? "activada" : "desactivada y acceso revocado"}.`,
                                        );
                                      } catch (e) {
                                        showToast("err", e instanceof Error ? e.message : "Error");
                                      }
                                    })
                                  }
                                  className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                                    stf.active
                                      ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                      : "border-[#192B46] bg-[#FFF8F0] text-[#192B46] hover:bg-[#D1FAE5]"
                                  }`}
                                >
                                  {stf.active ? "Quitar / Desactivar Acceso" : "Reactivar Acceso"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startTransition(async () => {
                                      try {
                                        await adminDeleteStaffAccountAction(stf.id);
                                        await refreshSnapshot();
                                        showToast(
                                          "ok",
                                          `Cuenta ${stf.email} eliminada permanentemente y acceso revocado.`,
                                        );
                                      } catch (e) {
                                        showToast("err", e instanceof Error ? e.message : "Error");
                                      }
                                    })
                                  }
                                  className="rounded border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                                >
                                  🗑 Eliminar Cuenta
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Editor Dinámico de Roles, Permisos, Campos Sensibles y Bodegas (Super Admin OWNER & Admin Pro) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#192B46]">
                      🧩 EDITOR DE ROLES, PERMISOS, CAMPOS SENSIBLES Y VISTAS
                    </span>
                    <h3 className="mt-1 text-sm font-bold text-slate-900">
                      Crear, Duplicar, Editar y Archivar Puestos Personalizados sin Tocar Código
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Cada rol nuevo empieza con <strong>0 permisos</strong>. Configura pestañas, acciones (ver, crear, editar, aprobar, anular, exportar), campos sensibles (costo por SKU, ganancias, gastos, PII) y alcance por bodega.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomRoleId(null);
                      setCustomRoleName("");
                      setCustomRoleDesc("");
                      setCustomRoleBase("VIEWER");
                      setCustomRoleModules({});
                      setCustomRoleFields([]);
                      setCustomRoleWarehouses([]);
                    }}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    + Nuevo Rol en Blanco (0 Permisos)
                  </button>
                </div>

                {/* Lista de Roles Personalizados Existentes */}
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  {(data.customRoles ?? [])
                    .filter((cr) => !cr.archived)
                    .map((cr) => {
                      const assignedUsers = (data.staffAccounts ?? []).filter(
                        (s) => s.customRoleId === cr.id,
                      );
                      return (
                        <div
                          key={cr.id}
                          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] font-bold text-[#192B46]">
                                {cr.id}
                              </span>
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                {assignedUsers.length} usuarios
                              </span>
                            </div>
                            <h4 className="mt-1 font-extrabold text-slate-900">{cr.name}</h4>
                            <p className="mt-1 text-[11px] text-slate-600">{cr.description}</p>
                            <p className="mt-2 text-[10px] font-semibold text-slate-500">
                              Bodegas:{" "}
                              {cr.allowedWarehouseIds.length === 0
                                ? "Todas"
                                : cr.allowedWarehouseIds.join(", ")}
                            </p>
                            <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
                              Campos sensibles:{" "}
                              {cr.sensitiveFields.length === 0
                                ? "Ninguno (Costos ocultos)"
                                : cr.sensitiveFields.join(", ")}
                            </p>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200/80 pt-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCustomRoleId(cr.id);
                                setCustomRoleName(cr.name);
                                setCustomRoleDesc(cr.description);
                                setCustomRoleBase(cr.baseRole);
                                setCustomRoleModules(cr.modulePermissions ?? {});
                                setCustomRoleFields(cr.sensitiveFields ?? []);
                                setCustomRoleWarehouses(cr.allowedWarehouseIds ?? []);
                              }}
                              className="rounded-lg bg-[#192B46] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#111E33]"
                            >
                              ✎ Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCustomRoleId(null);
                                setCustomRoleName(`${cr.name} (Copia)`);
                                setCustomRoleDesc(cr.description);
                                setCustomRoleBase(cr.baseRole);
                                setCustomRoleModules(cr.modulePermissions ?? {});
                                setCustomRoleFields(cr.sensitiveFields ?? []);
                                setCustomRoleWarehouses(cr.allowedWarehouseIds ?? []);
                              }}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              ⧉ Duplicar
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                startTransition(async () => {
                                  try {
                                    await adminArchiveCustomRoleAction({
                                      roleId: cr.id,
                                      reassignToBaseRole: "VIEWER",
                                    });
                                    await refreshSnapshot();
                                    showToast(
                                      "ok",
                                      `Rol "${cr.name}" archivado y personal reasignado.`,
                                    );
                                  } catch (e) {
                                    showToast("err", e instanceof Error ? e.message : "Error");
                                  }
                                })
                              }
                              className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              🗄️ Archivar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>

                {/* Formulario Constructor de Rol Personalizado */}
                <div className="mt-5 rounded-xl border border-emerald-700/25 bg-[#FFF8F0]/40 p-4 text-xs">
                  <p className="font-extrabold text-slate-900">
                    {editingCustomRoleId
                      ? `✎ Editando Puesto: ${customRoleName} (${editingCustomRoleId})`
                      : "➕ Crear Nuevo Puesto Personalizado (Inicia con 0 permisos)"}
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700">
                        Nombre del Puesto *
                      </label>
                      <input
                        value={customRoleName}
                        onChange={(e) => setCustomRoleName(e.target.value)}
                        placeholder="Ej. Bodega Bogotá · Operador"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700">
                        Descripción y Alcance *
                      </label>
                      <input
                        value={customRoleDesc}
                        onChange={(e) => setCustomRoleDesc(e.target.value)}
                        placeholder="Ej. Recibe y despacha solo en Bogotá"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700">
                        Rol Base Técnico
                      </label>
                      <select
                        value={customRoleBase}
                        onChange={(e) => setCustomRoleBase(e.target.value as UserRole)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="WAREHOUSE_OPERATOR">WAREHOUSE_OPERATOR</option>
                        <option value="INVENTORY_MANAGER">INVENTORY_MANAGER</option>
                        <option value="SALES_MANAGER">SALES_MANAGER</option>
                        <option value="MARKETING">MARKETING</option>
                        <option value="SUPPORT">SUPPORT</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>
                    </div>
                  </div>

                  {/* Selección de Campos Sensibles y Bodegas */}
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-white p-3">
                      <p className="text-[11px] font-bold text-slate-800">
                        🔒 Campos Sensibles Autorizados (Desmarca para ocultar costos y ganancias)
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(
                          [
                            { id: "field:sku_cost", label: "Costo por SKU" },
                            { id: "field:profit_and_margin", label: "Ganancias y Márgenes" },
                            { id: "field:marketing_spend", label: "Gasto de Campañas" },
                            { id: "field:customer_pii", label: "Datos Personales Clientes" },
                          ] as Array<{ id: SensitiveFieldPermission; label: string }>
                        ).map((fld) => {
                          const checked = customRoleFields.includes(fld.id);
                          return (
                            <label
                              key={fld.id}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setCustomRoleFields((prev) => [...prev, fld.id]);
                                  } else {
                                    setCustomRoleFields((prev) =>
                                      prev.filter((item) => item !== fld.id),
                                    );
                                  }
                                }}
                              />
                              <span>{fld.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-white p-3">
                      <p className="text-[11px] font-bold text-slate-800">
                        🏢 Alcance por Bodega (Vacío = Todas las bodegas)
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {data.warehouses.map((wh) => {
                          const checked = customRoleWarehouses.includes(wh.id);
                          return (
                            <label
                              key={wh.id}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setCustomRoleWarehouses((prev) => [...prev, wh.id]);
                                  } else {
                                    setCustomRoleWarehouses((prev) =>
                                      prev.filter((item) => item !== wh.id),
                                    );
                                  }
                                }}
                              />
                              <span>
                                {wh.code} ({wh.city})
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Matriz de Módulos y Acciones */}
                  <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-[11px] font-bold text-slate-800">
                      🗂️ Permisos por Pestaña / Subpestaña y Acción (Ver, Crear, Editar, Aprobar, Anular, Exportar)
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {(
                        [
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
                          "discounts",
                          "warehouses",
                          "purchasing",
                          "payments",
                          "settings",
                          "audit",
                        ] as AdminModuleId[]
                      ).map((modId) => {
                        const activeActs = customRoleModules[modId] ?? [];
                        return (
                          <div
                            key={modId}
                            className="rounded-lg border border-slate-200 bg-slate-50/70 p-2"
                          >
                            <p className="font-mono text-[11px] font-extrabold text-slate-900">
                              {modId}
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {(
                                ["view", "create", "edit", "approve", "void", "export"] as RoleActionPermission[]
                              ).map((act) => {
                                const hasAct = activeActs.includes(act);
                                return (
                                  <button
                                    key={act}
                                    type="button"
                                    onClick={() => {
                                      setCustomRoleModules((prev) => {
                                        const curr = prev[modId] ?? [];
                                        const next = curr.includes(act)
                                          ? curr.filter((a) => a !== act)
                                          : [...curr, act];
                                        return { ...prev, [modId]: next };
                                      });
                                    }}
                                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                      hasAct
                                        ? "bg-[#192B46] text-white"
                                        : "border border-slate-300 bg-white text-slate-600"
                                    }`}
                                  >
                                    {act}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Vista Previa de Impacto antes de Guardar */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-700/20 bg-white p-3">
                    <div className="text-[11px] text-slate-700">
                      <strong>Vista previa efectiva:</strong>{" "}
                      {Object.values(customRoleModules).filter((a) => (a?.length ?? 0) > 0).length}{" "}
                      módulos con acceso · Campos sensibles:{" "}
                      <strong>{customRoleFields.join(", ") || "Ninguno"}</strong> · Bodegas:{" "}
                      <strong>{customRoleWarehouses.join(", ") || "Todas"}</strong>
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            await adminUpsertCustomRoleAction({
                              id: editingCustomRoleId ?? undefined,
                              name: customRoleName,
                              description: customRoleDesc,
                              baseRole: customRoleBase,
                              modulePermissions: customRoleModules,
                              sensitiveFields: customRoleFields,
                              allowedWarehouseIds: customRoleWarehouses,
                            });
                            await refreshSnapshot();
                            setEditingCustomRoleId(null);
                            setCustomRoleName("");
                            setCustomRoleDesc("");
                            setCustomRoleModules({});
                            setCustomRoleFields([]);
                            setCustomRoleWarehouses([]);
                            showToast("ok", "Puesto personalizado guardado y aplicado.");
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error guardando rol");
                          }
                        })
                      }
                      className="rounded-xl bg-[#192B46] px-4 py-2 text-xs font-bold text-white hover:bg-[#111E33]"
                    >
                      ✓ Guardar Puesto Personalizado
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Gestión de Datos Operativos y Limpieza de Entorno
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Vacía todos los pedidos, clientes, envíos, devoluciones, traslados y órdenes de compra para dejar las tablas operativas en cero conservando el catálogo base de productos para perros Samba Pet.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        try {
                          await adminClearOperationalDataAction();
                          await refreshSnapshot();
                          showToast(
                            "ok",
                            "Tablas operativas reiniciadas en cero y acción registrada en el Audit Log.",
                          );
                        } catch (e) {
                          showToast("err", e instanceof Error ? e.message : "Error");
                        }
                      })
                    }
                    className="rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-800 hover:bg-red-100"
                  >
                    🧹 Vaciar Datos Operativos (Dejar en Cero)
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      🛡️ Registro Inmutable de Auditoría de Seguridad y Operaciones (Vista Rápida)
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Mostrando los últimos eventos registrados. Abre el Centro de Auditoría 100% para filtrar por usuario, eliminaciones, ediciones (Antes → Después) y módulos.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection("audit")}
                    className="rounded-xl bg-[#192B46] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#111E33]"
                  >
                    🛡️ Abrir Auditoría 100% e Historial Completo ({data.auditLogs.length})
                  </button>
                </div>
                <ul className="mt-4 divide-y divide-slate-100 text-xs">
                  {data.auditLogs.slice(0, 12).map((log) => (
                    <li key={log.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                      <div>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold">
                          {log.action}
                        </span>
                        <span className="ml-2 text-slate-800">{log.summary}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {log.actorEmail} ({log.actorRole}) ·{" "}
                        {new Date(log.createdAt).toLocaleString("es-CO", { timeZone: "UTC" })}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* ================================================================
              15. CENTRO DE AUDITORÍA 100% E HISTORIAL DE USUARIOS Y CAMBIOS
             ================================================================ */}
          {section === "audit" && (() => {
            type AuditCategory = "DELETED" | "EDITED" | "CREATED" | "STOCK_MOVEMENTS" | "SECURITY";
            type AuditModule =
              | "PRODUCTS"
              | "INVENTORY"
              | "CUSTOMERS"
              | "ORDERS"
              | "SHIPPING"
              | "REVIEWS_DISCOUNTS"
              | "SECURITY_ADMIN";

            interface UnifiedAuditRecord {
              id: string;
              createdAt: string;
              actorEmail: string;
              actorRole: string;
              action: string;
              actionLabel: string;
              category: AuditCategory;
              module: AuditModule;
              moduleLabel: string;
              entityType: string;
              entityId: string;
              summary: string;
              changeChips: string[];
            }

            const classifyActionCategory = (action: string): AuditCategory => {
              const upper = action.toUpperCase();
              if (
                upper.includes("DELETE") ||
                upper.includes("ARCHIVED") ||
                upper.includes("CLEARED") ||
                upper.includes("REMOVED")
              ) {
                return "DELETED";
              }
              if (
                upper.includes("LOGIN") ||
                upper.includes("LOGOUT") ||
                upper.includes("ROLE_SWITCH") ||
                upper.includes("AUTH") ||
                upper.includes("WOMPI_CREDENTIALS") ||
                upper.includes("WOMPI_LIVE")
              ) {
                return "SECURITY";
              }
              if (
                upper.includes("CREATED") ||
                upper.includes("RESTORED") ||
                upper.includes("RECEIVED") ||
                upper.includes("SUBMITTED") ||
                upper.includes("IMPORTED")
              ) {
                return "CREATED";
              }
              return "EDITED";
            };

            const classifyModule = (entityType: string, action: string): { module: AuditModule; label: string } => {
              const et = entityType.toLowerCase();
              const act = action.toUpperCase();
              if (et.includes("product") || act.includes("PRODUCT_")) {
                return { module: "PRODUCTS", label: "📦 Productos y Ofertas" };
              }
              if (
                et.includes("inventory") ||
                et.includes("warehouse") ||
                et.includes("transfer") ||
                et.includes("purchaseorder") ||
                et.includes("supplier") ||
                act.includes("INVENTORY_") ||
                act.includes("WAREHOUSE_") ||
                act.includes("TRANSFER_") ||
                act.includes("SUPPLIER_") ||
                act.includes("PURCHASE_ORDER")
              ) {
                return { module: "INVENTORY", label: "📊 Inventario, Bodegas y Proveedores" };
              }
              if (
                et.includes("customer") ||
                et.includes("b2binquiry") ||
                et.includes("abandonedcart") ||
                act.includes("CUSTOMER_") ||
                act.includes("B2B_") ||
                act.includes("ABANDONED_CART")
              ) {
                return { module: "CUSTOMERS", label: "👥 Clientes, Niveles y Formularios" };
              }
              if (
                et.includes("order") ||
                et.includes("payment") ||
                et.includes("cod") ||
                act.includes("ORDER_") ||
                act.includes("PAYMENT_") ||
                act.includes("COD_")
              ) {
                return { module: "ORDERS", label: "🛒 Pedidos, Pagos y Contra Entrega" };
              }
              if (
                et.includes("shipment") ||
                et.includes("return") ||
                act.includes("SHIPMENT_") ||
                act.includes("RETURN_")
              ) {
                return { module: "SHIPPING", label: "🚚 Envíos y Devoluciones" };
              }
              if (
                et.includes("review") ||
                et.includes("discount") ||
                act.includes("REVIEW") ||
                act.includes("DISCOUNT_")
              ) {
                return { module: "REVIEWS_DISCOUNTS", label: "★ Reseñas y Descuentos" };
              }
              return { module: "SECURITY_ADMIN", label: "🔐 Usuarios Admin y Seguridad" };
            };

            const humanizeActionCode = (action: string, category: AuditCategory): string => {
              const map: Record<string, string> = {
                PRODUCT_CREATED: "Creó Producto en Catálogo",
                PRODUCT_UPDATED: "Editó Producto / Precio / Oferta",
                PRODUCT_DELETED: "Eliminó Producto del Catálogo",
                PRODUCT_ARCHIVED_HISTORICAL_SALES: "Archivó Producto con Ventas Históricas",
                INVENTORY_ADJUSTED: "Ajustó Existencias de Inventario",
                INVENTORY_LOW_STOCK_THRESHOLD_UPDATED: "Cambió Stock Mínimo de Alerta",
                INVENTORY_KARDEX_MOVEMENT: "Movimiento Kardex de Stock",
                CUSTOMER_CREATED: "Registró Nuevo Cliente",
                CUSTOMER_UPDATED: "Editó Ficha de Cliente",
                CUSTOMER_TIER_UPDATED: "Cambió Nivel de Cliente (PRO / Normal / Interesado)",
                CUSTOMER_ARCHIVED_IN_ADMIN: "Ocultó Cliente en Panel (Conservado en DB)",
                CUSTOMER_RESTORED_IN_ADMIN: "Restauró Cliente desde PostgreSQL",
                CUSTOMER_PRIVACY_SIC_UPDATED: "Actualizó Consentimiento de Marketing Cliente",
                CUSTOMER_SIC_SUPPRESSED: "Anonimizó Datos Personales (Supresión SIC Ley 1581)",
                B2B_SUPPLIER_INQUIRY_RECEIVED: "Recibió Formulario de Distribuidor / Interesado",
                ORDER_CREATED: "Nuevo Pedido Creado",
                ORDER_STATUS_CHANGED: "Cambió Estado de Pedido",
                ORDER_FULFILLMENT_UPDATED: "Actualizó Alistamiento / Despacho de Pedido",
                ORDER_CANCELLED: "Canceló Pedido y Liberó Stock",
                ORDER_DELETED: "Eliminó Pedido del Sistema",
                COD_ORDER_CONFIRMED: "Confirmó Pedido Contra Entrega (COD)",
                COD_DELIVERY_UPDATED: "Actualizó Entrega / Recaudo Contra Entrega",
                COD_SETTINGS_UPDATED: "Modificó Reglas de Contra Entrega",
                PAYMENT_RECONCILED_MANUAL: "Concilió Pago Manualmente",
                PAYMENT_DISBURSED_TO_BANK: "Marcó Pago Desembolsado en Banco",
                SHIPMENT_CREATED: "Generó Guía de Envío",
                SHIPMENT_TRACKING_UPDATED: "Registró Evento de Rastreo de Envío",
                RETURN_CREATED: "Registró Solicitud de Devolución (RMA)",
                RETURN_INSPECTED: "Inspeccionó Devolución y Reintegró Stock",
                WAREHOUSE_CREATED: "Creó Nueva Bodega",
                WAREHOUSE_DELETED: "Eliminó Bodega",
                SUPPLIER_CREATED: "Registró Nuevo Proveedor",
                SUPPLIER_DELETED: "Eliminó Proveedor",
                TRANSFER_CREATED: "Creó Traslado entre Bodegas",
                TRANSFER_RECEIVED: "Recibió Traslado en Bodega Destino",
                PURCHASE_ORDER_CREATED: "Emitió Orden de Compra a Proveedor",
                PURCHASE_ORDER_RECEIVED: "Recibió Mercancía de Orden de Compra",
                DISCOUNT_CREATED: "Creó Código de Descuento",
                DISCOUNT_DELETED: "Eliminó Código de Descuento",
                CUSTOMER_REVIEW_SUBMITTED: "Nueva Reseña de Cliente Recibida",
                REVIEW_MODERATED: "Moderó / Cambió Estado de Reseña",
                CUSTOMER_REVIEWS_IMPORTED: "Importó Lote de Reseñas",
                HISTORICAL_REVIEWS_RESTORED: "Restauró Reseñas Históricas",
                STAFF_ACCOUNT_CREATED: "Creó Cuenta de Usuario Admin / Equipo",
                STAFF_ACCOUNT_UPDATED: "Editó Permisos / Cuenta de Usuario Admin",
                STAFF_ACCOUNT_STATUS_CHANGED: "Activó / Desactivó Usuario Admin",
                STAFF_ACCOUNT_DELETED: "Eliminó Cuenta de Usuario Admin",
                STAFF_TOTP_ENROLLED: "Activó Autenticador 2FA TOTP",
                CUSTOM_ROLE_UPSERTED: "Creó / Editó Rol Personalizado",
                CUSTOM_ROLE_ARCHIVED: "Archivó Rol Personalizado",
                ADMIN_STEP1_PASSWORD_VERIFIED: "Verificó Contraseña (Paso 1 de 2FA)",
                ADMIN_STEP2_TOTP_VERIFIED: "Verificó Código TOTP 2FA (Paso 2)",
                ADMIN_LOGIN_SUCCESS: "Inicio de Sesión Exitoso en Admin",
                ADMIN_LOGIN_FAILED: "Intento Fallido de Inicio de Sesión",
                ADMIN_LOGOUT: "Cerró Sesión en Admin",
                ADMIN_ROLE_SWITCHED: "Cambió Rol Activo de Simulación",
                OPERATIONAL_DATA_CLEARED: "Vació Tablas Operativas del Sistema",
                ABANDONED_CART_CONFIG_UPDATED: "Editó Configuración de Carritos Abandonados",
                WOMPI_CREDENTIALS_UPDATED: "Actualizó Credenciales de Pasarela Wompi",
                WOMPI_LIVE_PAYMENTS_UPDATED: "Cambió Autorización de Pagos en Vivo Wompi",
              };
              if (map[action]) return map[action];
              if (category === "DELETED") return `Eliminó / Ocultó (${action})`;
              if (category === "CREATED") return `Creó / Registró (${action})`;
              if (category === "SECURITY") return `Evento de Seguridad (${action})`;
              return `Editó / Modificó (${action})`;
            };

            const extractChangeChips = (summary: string): string[] => {
              const parts = summary
                .split(" · ")
                .map((s) => s.trim())
                .filter((s) => s.includes("→") || s.toLowerCase().includes("actualizad") || s.toLowerCase().includes("eliminad") || s.toLowerCase().includes("stock"));
              return parts;
            };

            const auditRecordsFromLogs: UnifiedAuditRecord[] = data.auditLogs.map((log) => {
              const category = classifyActionCategory(log.action);
              const modInfo = classifyModule(log.entityType, log.action);
              return {
                id: log.id,
                createdAt: log.createdAt,
                actorEmail: log.actorEmail || "sistema@sambapet.co",
                actorRole: log.actorRole || "ADMIN",
                action: log.action,
                actionLabel: humanizeActionCode(log.action, category),
                category,
                module: modInfo.module,
                moduleLabel: modInfo.label,
                entityType: log.entityType,
                entityId: log.entityId,
                summary: log.summary,
                changeChips: extractChangeChips(log.summary),
              };
            });

            const warehouseNameById = new Map(
              data.warehouses.map((w) => [w.id, `${w.name} (${w.code})`]),
            );

            const auditRecordsFromMovements: UnifiedAuditRecord[] = data.inventoryMovements.map((mov) => {
              const sign = mov.quantityDelta >= 0 ? `+${mov.quantityDelta}` : `${mov.quantityDelta}`;
              const whLabel = warehouseNameById.get(mov.warehouseId) ?? mov.warehouseId;
              const summaryText = `SKU ${mov.sku} (${mov.productTitle ?? mov.reference}) en ${whLabel} · Cantidad: ${sign} uds · Stock Antes → Después: ${mov.previousAvailable} → ${mov.newAvailable} uds · Motivo: ${mov.reason || mov.category}`;
              return {
                id: `kardex-${mov.id}`,
                createdAt: mov.timestamp,
                actorEmail: mov.userResponsible || "sistema@sambapet.co",
                actorRole: "INVENTORY_KARDEX",
                action: `KARDEX_${mov.category}`,
                actionLabel: `Movimiento de Stock (${mov.category})`,
                category: "STOCK_MOVEMENTS",
                module: "INVENTORY",
                moduleLabel: "📊 Inventario, Bodegas y Proveedores",
                entityType: "InventoryMovement",
                entityId: mov.sku,
                summary: summaryText,
                changeChips: [
                  `Delta: ${sign} uds`,
                  `Stock: ${mov.previousAvailable} → ${mov.newAvailable} uds`,
                  `Bodega: ${whLabel}`,
                ],
              };
            });

            const allUnifiedRecords: UnifiedAuditRecord[] = [
              ...auditRecordsFromLogs,
              ...auditRecordsFromMovements,
            ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

            const totalDeletedCount = allUnifiedRecords.filter((r) => r.category === "DELETED").length;
            const totalEditedCount = allUnifiedRecords.filter((r) => r.category === "EDITED").length;
            const totalCreatedCount = allUnifiedRecords.filter((r) => r.category === "CREATED").length;
            const totalStockMovCount = allUnifiedRecords.filter((r) => r.category === "STOCK_MOVEMENTS").length;
            const totalSecurityCount = allUnifiedRecords.filter((r) => r.category === "SECURITY").length;

            // Distinct users summary
            const userActivityMap = new Map<
              string,
              {
                email: string;
                role: string;
                total: number;
                deleted: number;
                edited: number;
                created: number;
                security: number;
                lastActiveAt: string;
              }
            >();
            for (const rec of allUnifiedRecords) {
              const key = rec.actorEmail.toLowerCase();
              const existing = userActivityMap.get(key);
              if (!existing) {
                userActivityMap.set(key, {
                  email: rec.actorEmail,
                  role: rec.actorRole,
                  total: 1,
                  deleted: rec.category === "DELETED" ? 1 : 0,
                  edited: rec.category === "EDITED" || rec.category === "STOCK_MOVEMENTS" ? 1 : 0,
                  created: rec.category === "CREATED" ? 1 : 0,
                  security: rec.category === "SECURITY" ? 1 : 0,
                  lastActiveAt: rec.createdAt,
                });
              } else {
                existing.total += 1;
                if (rec.category === "DELETED") existing.deleted += 1;
                if (rec.category === "EDITED" || rec.category === "STOCK_MOVEMENTS") existing.edited += 1;
                if (rec.category === "CREATED") existing.created += 1;
                if (rec.category === "SECURITY") existing.security += 1;
                if (new Date(rec.createdAt).getTime() > new Date(existing.lastActiveAt).getTime()) {
                  existing.lastActiveAt = rec.createdAt;
                }
              }
            }
            const userSummaries = Array.from(userActivityMap.values()).sort((a, b) => b.total - a.total);

            const filteredAuditRecords = allUnifiedRecords.filter((rec) => {
              if (auditCategoryFilter !== "ALL" && rec.category !== auditCategoryFilter) {
                return false;
              }
              if (auditModuleFilter !== "ALL" && rec.module !== auditModuleFilter) {
                return false;
              }
              if (
                auditActorFilter !== "ALL" &&
                rec.actorEmail.toLowerCase() !== auditActorFilter.toLowerCase()
              ) {
                return false;
              }
              if (auditSearchQuery.trim()) {
                const q = auditSearchQuery.trim().toLowerCase();
                const haystack = `${rec.actorEmail} ${rec.actorRole} ${rec.action} ${rec.actionLabel} ${rec.moduleLabel} ${rec.entityType} ${rec.entityId} ${rec.summary}`.toLowerCase();
                if (!haystack.includes(q)) return false;
              }
              return true;
            });

            const getCategoryBadgeStyle = (cat: AuditCategory) => {
              switch (cat) {
                case "DELETED":
                  return {
                    badge: "border-red-300 bg-red-100 text-red-900",
                    cardBorder: "border-red-200 bg-red-50/35",
                    icon: "🗑️ ELIMINÓ / OCULTÓ",
                  };
                case "EDITED":
                  return {
                    badge: "border-amber-300 bg-amber-100 text-amber-900",
                    cardBorder: "border-amber-200/80 bg-white",
                    icon: "✏️ EDITÓ / CAMBIÓ",
                  };
                case "CREATED":
                  return {
                    badge: "border-emerald-300 bg-emerald-100 text-emerald-900",
                    cardBorder: "border-emerald-200/80 bg-white",
                    icon: "➕ CREÓ / RESTAURÓ",
                  };
                case "STOCK_MOVEMENTS":
                  return {
                    badge: "border-sky-300 bg-sky-100 text-sky-900",
                    cardBorder: "border-sky-200/80 bg-white",
                    icon: "📦 KARDEX STOCK",
                  };
                case "SECURITY":
                  return {
                    badge: "border-violet-300 bg-violet-100 text-violet-900",
                    cardBorder: "border-violet-200/80 bg-white",
                    icon: "🔐 ACCESO / SEGURIDAD",
                  };
              }
            };

            return (
              <div className="space-y-6">
                {/* Encabezado Principal de Auditoría 100% */}
                <div className="rounded-2xl border border-emerald-800/20 bg-white p-5 shadow-xs sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="inline-flex items-center gap-2 rounded-full border border-emerald-700/20 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-900">
                        <span>🛡️ AUDITORÍA INMUTABLE 100% DE LA APP</span>
                        <span>·</span>
                        <span>POSTGRESQL SYNC</span>
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-slate-900 sm:text-lg">
                        Historial Completo de Usuarios: Qué Eliminan, Qué Editan, Qué Cambian y Qué Crean
                      </h3>
                      <p className="mt-1 text-xs text-slate-600">
                        Cada acción realizada en Productos, Precios y Ofertas, Inventario, Clientes, Pedidos, Pagos, Envíos, Reseñas y Accesos queda grabada con usuario responsable, rol, fecha exacta en Colombia y detalle Antes → Después.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => refreshSnapshot()}
                        className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        ↻ Actualizar Historial
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadCsv(
                            `samba-pet-auditoria-100-app-${new Date().toISOString().slice(0, 10)}.csv`,
                            [
                              "ID Evento",
                              "Fecha y Hora (CO)",
                              "Usuario (Email)",
                              "Rol",
                              "Tipo de Operacion",
                              "Modulo",
                              "Accion Codigo",
                              "Accion Descripcion",
                              "Entidad",
                              "ID Entidad",
                              "Detalle Completo (Antes -> Despues)",
                            ],
                            filteredAuditRecords.map((r) => [
                              r.id,
                              new Date(r.createdAt).toLocaleString("es-CO", { timeZone: "UTC" }),
                              r.actorEmail,
                              r.actorRole,
                              r.category,
                              r.moduleLabel,
                              r.action,
                              r.actionLabel,
                              r.entityType,
                              r.entityId,
                              r.summary,
                            ]),
                          )
                        }
                        className="rounded-xl bg-[#192B46] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#111E33]"
                      >
                        ⬇ Descargar Auditoría CSV ({filteredAuditRecords.length})
                      </button>
                    </div>
                  </div>

                  {/* Tarjetas KPI Interactivas para Filtrar en 1 Clic */}
                  <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                    <button
                      type="button"
                      onClick={() => setAuditCategoryFilter("ALL")}
                      className={`rounded-2xl border p-3.5 text-left transition-all ${
                        auditCategoryFilter === "ALL"
                          ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                          : "border-slate-200 bg-slate-50/70 text-slate-900 hover:bg-slate-100"
                      }`}
                    >
                      <p className={`text-[10px] font-bold uppercase ${auditCategoryFilter === "ALL" ? "text-slate-300" : "text-slate-500"}`}>
                        📊 Todo el Historial
                      </p>
                      <p className="mt-1 text-xl font-black">{allUnifiedRecords.length}</p>
                      <p className={`mt-0.5 text-[10px] ${auditCategoryFilter === "ALL" ? "text-slate-300" : "text-slate-500"}`}>
                        100% eventos de la app
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAuditCategoryFilter(auditCategoryFilter === "DELETED" ? "ALL" : "DELETED")
                      }
                      className={`rounded-2xl border p-3.5 text-left transition-all ${
                        auditCategoryFilter === "DELETED"
                          ? "border-red-700 bg-red-700 text-white shadow-sm"
                          : "border-red-200 bg-red-50/70 text-red-950 hover:bg-red-100/70"
                      }`}
                    >
                      <p className={`text-[10px] font-bold uppercase ${auditCategoryFilter === "DELETED" ? "text-red-100" : "text-red-700"}`}>
                        🗑️ Qué Eliminaron
                      </p>
                      <p className="mt-1 text-xl font-black">{totalDeletedCount}</p>
                      <p className={`mt-0.5 text-[10px] ${auditCategoryFilter === "DELETED" ? "text-red-100" : "text-red-700"}`}>
                        Borrados u ocultados
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAuditCategoryFilter(auditCategoryFilter === "EDITED" ? "ALL" : "EDITED")
                      }
                      className={`rounded-2xl border p-3.5 text-left transition-all ${
                        auditCategoryFilter === "EDITED"
                          ? "border-amber-600 bg-amber-600 text-white shadow-sm"
                          : "border-amber-200 bg-amber-50/70 text-amber-950 hover:bg-amber-100/70"
                      }`}
                    >
                      <p className={`text-[10px] font-bold uppercase ${auditCategoryFilter === "EDITED" ? "text-amber-100" : "text-amber-800"}`}>
                        ✏️ Qué Editaron
                      </p>
                      <p className="mt-1 text-xl font-black">{totalEditedCount}</p>
                      <p className={`mt-0.5 text-[10px] ${auditCategoryFilter === "EDITED" ? "text-amber-100" : "text-amber-800"}`}>
                        Cambios Antes → Después
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAuditCategoryFilter(auditCategoryFilter === "CREATED" ? "ALL" : "CREATED")
                      }
                      className={`rounded-2xl border p-3.5 text-left transition-all ${
                        auditCategoryFilter === "CREATED"
                          ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                          : "border-emerald-200 bg-emerald-50/70 text-emerald-950 hover:bg-emerald-100/70"
                      }`}
                    >
                      <p className={`text-[10px] font-bold uppercase ${auditCategoryFilter === "CREATED" ? "text-emerald-100" : "text-emerald-800"}`}>
                        ➕ Qué Crearon
                      </p>
                      <p className="mt-1 text-xl font-black">{totalCreatedCount}</p>
                      <p className={`mt-0.5 text-[10px] ${auditCategoryFilter === "CREATED" ? "text-emerald-100" : "text-emerald-800"}`}>
                        Nuevos y restaurados
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAuditCategoryFilter(
                          auditCategoryFilter === "STOCK_MOVEMENTS" ? "ALL" : "STOCK_MOVEMENTS",
                        )
                      }
                      className={`rounded-2xl border p-3.5 text-left transition-all ${
                        auditCategoryFilter === "STOCK_MOVEMENTS"
                          ? "border-sky-700 bg-sky-700 text-white shadow-sm"
                          : "border-sky-200 bg-sky-50/70 text-sky-950 hover:bg-sky-100/70"
                      }`}
                    >
                      <p className={`text-[10px] font-bold uppercase ${auditCategoryFilter === "STOCK_MOVEMENTS" ? "text-sky-100" : "text-sky-800"}`}>
                        📦 Kardex Stock
                      </p>
                      <p className="mt-1 text-xl font-black">{totalStockMovCount}</p>
                      <p className={`mt-0.5 text-[10px] ${auditCategoryFilter === "STOCK_MOVEMENTS" ? "text-sky-100" : "text-sky-800"}`}>
                        Entradas, salidas y ajustes
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAuditCategoryFilter(auditCategoryFilter === "SECURITY" ? "ALL" : "SECURITY")
                      }
                      className={`rounded-2xl border p-3.5 text-left transition-all ${
                        auditCategoryFilter === "SECURITY"
                          ? "border-violet-700 bg-violet-700 text-white shadow-sm"
                          : "border-violet-200 bg-violet-50/70 text-violet-950 hover:bg-violet-100/70"
                      }`}
                    >
                      <p className={`text-[10px] font-bold uppercase ${auditCategoryFilter === "SECURITY" ? "text-violet-100" : "text-violet-800"}`}>
                        🔐 Accesos Users
                      </p>
                      <p className="mt-1 text-xl font-black">{totalSecurityCount}</p>
                      <p className={`mt-0.5 text-[10px] ${auditCategoryFilter === "SECURITY" ? "text-violet-100" : "text-violet-800"}`}>
                        Logins y permisos
                      </p>
                    </button>
                  </div>
                </div>

                {/* Resumen por Usuario / Quién hizo cambios o eliminó */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        👤 Actividad Consolidada por Usuario (Toca un usuario para ver solo su historial)
                      </h4>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Supervisa cuántas eliminaciones, ediciones, creaciones e inicios de sesión ha ejecutado cada cuenta.
                      </p>
                    </div>
                    {auditActorFilter !== "ALL" && (
                      <button
                        type="button"
                        onClick={() => setAuditActorFilter("ALL")}
                        className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
                      >
                        ✕ Ver todos los usuarios
                      </button>
                    )}
                  </div>

                  <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {userSummaries.map((u) => {
                      const isSelected =
                        auditActorFilter.toLowerCase() === u.email.toLowerCase();
                      return (
                        <button
                          key={u.email}
                          type="button"
                          onClick={() =>
                            setAuditActorFilter(isSelected ? "ALL" : u.email)
                          }
                          className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                            isSelected
                              ? "border-[#192B46] bg-[#FFF8F0] ring-2 ring-[#192B46]/20"
                              : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-extrabold text-slate-900">
                                👤 {u.email}
                              </p>
                              <span className="mt-0.5 inline-block rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                                {u.role}
                              </span>
                            </div>
                            <span className="shrink-0 rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                              {u.total} acciones
                            </span>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                            <span className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-red-800">
                              🗑️ Eliminó: {u.deleted}
                            </span>
                            <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800">
                              ✏️ Editó: {u.edited}
                            </span>
                            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-800">
                              ➕ Creó: {u.created}
                            </span>
                            {u.security > 0 && (
                              <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-violet-800">
                                🔐 Accesos: {u.security}
                              </span>
                            )}
                          </div>

                          <p className="mt-2 text-[10px] text-slate-500">
                            Última actividad: {new Date(u.lastActiveAt).toLocaleString("es-CO", { timeZone: "UTC" })}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Barra de Búsqueda y Filtros Detallados */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="sm:col-span-2 lg:col-span-1">
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">
                        🔎 Buscar cambio, SKU, producto, cliente o precio
                      </label>
                      <input
                        type="search"
                        value={auditSearchQuery}
                        onChange={(e) => setAuditSearchQuery(e.target.value)}
                        placeholder="Ej. FIL-001, $130.000, eliminó, cliente..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-[#192B46] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">
                        ⚡ Qué hizo el usuario (Tipo de Acción)
                      </label>
                      <select
                        value={auditCategoryFilter}
                        onChange={(e) =>
                          setAuditCategoryFilter(
                            e.target.value as typeof auditCategoryFilter,
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#192B46] focus:outline-none"
                      >
                        <option value="ALL">📊 Todas las acciones ({allUnifiedRecords.length})</option>
                        <option value="DELETED">🗑️ Solo Eliminaciones / Ocultados ({totalDeletedCount})</option>
                        <option value="EDITED">✏️ Solo Ediciones y Cambios ({totalEditedCount})</option>
                        <option value="CREATED">➕ Solo Creaciones y Restauraciones ({totalCreatedCount})</option>
                        <option value="STOCK_MOVEMENTS">📦 Solo Movimientos de Stock Kardex ({totalStockMovCount})</option>
                        <option value="SECURITY">🔐 Solo Inicios de Sesión y Seguridad ({totalSecurityCount})</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">
                        🗂️ Módulo de la Aplicación
                      </label>
                      <select
                        value={auditModuleFilter}
                        onChange={(e) =>
                          setAuditModuleFilter(
                            e.target.value as typeof auditModuleFilter,
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#192B46] focus:outline-none"
                      >
                        <option value="ALL">🌐 Todos los módulos (100% App)</option>
                        <option value="PRODUCTS">📦 Productos, Precios y Ofertas</option>
                        <option value="INVENTORY">📊 Inventario, Bodegas y Proveedores</option>
                        <option value="CUSTOMERS">👥 Clientes, Niveles y Formularios</option>
                        <option value="ORDERS">🛒 Pedidos, Pagos y Contra Entrega</option>
                        <option value="SHIPPING">🚚 Envíos y Devoluciones</option>
                        <option value="REVIEWS_DISCOUNTS">★ Reseñas y Descuentos</option>
                        <option value="SECURITY_ADMIN">🔐 Usuarios Admin y Seguridad</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">
                        👤 Filtrar por Usuario / Responsable
                      </label>
                      <select
                        value={auditActorFilter}
                        onChange={(e) => setAuditActorFilter(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#192B46] focus:outline-none"
                      >
                        <option value="ALL">👥 Todos los usuarios ({userSummaries.length})</option>
                        {userSummaries.map((u) => (
                          <option key={u.email} value={u.email}>
                            {u.email} ({u.total} eventos)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {(auditCategoryFilter !== "ALL" ||
                    auditModuleFilter !== "ALL" ||
                    auditActorFilter !== "ALL" ||
                    auditSearchQuery.trim() !== "") && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <p className="text-xs font-semibold text-slate-600">
                        Mostrando <span className="font-extrabold text-slate-900">{filteredAuditRecords.length}</span> de{" "}
                        <span className="font-extrabold text-slate-900">{allUnifiedRecords.length}</span> eventos auditados
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setAuditCategoryFilter("ALL");
                          setAuditModuleFilter("ALL");
                          setAuditActorFilter("ALL");
                          setAuditSearchQuery("");
                        }}
                        className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100"
                      >
                        ✕ Limpiar todos los filtros
                      </button>
                    </div>
                  )}

                  {/* Línea de Tiempo Detallada de Auditoría */}
                  <div className="mt-5 space-y-3">
                    {filteredAuditRecords.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                        <p className="text-sm font-bold text-slate-700">
                          No se encontraron eventos de auditoría con los filtros seleccionados.
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Prueba limpiando los filtros o seleccionando &quot;Todas las acciones&quot;.
                        </p>
                      </div>
                    ) : (
                      filteredAuditRecords.map((rec) => {
                        const style = getCategoryBadgeStyle(rec.category);
                        return (
                          <div
                            key={rec.id}
                            className={`rounded-2xl border p-4 shadow-2xs transition-colors ${style.cardBorder}`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-[11px] font-extrabold ${style.badge}`}
                                >
                                  {style.icon}
                                </span>
                                <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                                  {rec.moduleLabel}
                                </span>
                                <span className="font-mono text-[11px] font-bold text-slate-900">
                                  {rec.actionLabel}
                                </span>
                                <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                                  {rec.action}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="rounded-lg border border-slate-300 bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-800">
                                  👤 {rec.actorEmail}
                                </span>
                                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                                  {rec.actorRole}
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-slate-500">
                                  🕒 {new Date(rec.createdAt).toLocaleString("es-CO", { timeZone: "UTC" })}
                                </span>
                              </div>
                            </div>

                            {/* Detalle Exacto de Qué Eliminó / Qué Editó / Qué Cambió */}
                            <p className="mt-2.5 text-xs font-medium leading-relaxed text-slate-900 sm:text-sm">
                              {rec.summary}
                            </p>

                            {/* Chips Visuales de Cambios Antes -> Después */}
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                Entidad: {rec.entityType} · ID: {rec.entityId}
                              </span>
                              {rec.changeChips.map((chip, cIdx) => (
                                <span
                                  key={`${rec.id}-chip-${cIdx}`}
                                  className="rounded-md border border-emerald-700/25 bg-emerald-50/90 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-950"
                                >
                                  {chip}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {section === "notifications" && (
            <AdminNotificationsSection
              currentUserId={data.session.userId}
              initialSubscriptions={data.adminPushSubscriptions ?? []}
              initialDeliveries={data.adminPushDeliveries ?? []}
              onShowToast={showToast}
              onRefreshParent={refreshSnapshot}
            />
          )}
        </div>
      </div>
    </div>
  );
}
