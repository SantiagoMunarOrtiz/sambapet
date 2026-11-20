"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  adminAdjustInventoryAction,
  adminAppendTrackingEventAction,
  adminClearOperationalDataAction,
  adminConfirmCodOrderAction,
  adminCreateDiscountAction,
  adminCreateProductAction,
  adminCreatePurchaseOrderAction,
  adminCreateShipmentAction,
  adminCreateTransferAction,
  adminCreateWarehouseAction,
  adminDeleteCustomerAction,
  adminDeleteDiscountAction,
  adminDeleteOrderAction,
  adminDeleteProductAction,
  adminDeleteWarehouseAction,
  adminImportReviewsAction,
  adminInspectReturnAction,
  adminMarkPaymentSettledInBankAction,
  adminModerateReviewAction,
  adminProcessAbandonedCartsAction,
  adminReceivePurchaseOrderAction,
  adminReceiveTransferAction,
  adminReconcilePaymentAction,
  adminRestoreHistoricalReviewsAction,
  adminRunAutomationRulesAction,
  adminRunFullE2EAutomationAction,
  adminSaveWompiCredentialsAction,
  adminSetWompiLiveAuthorizationAction,
  adminSyncTransactionWithWompiApiAction,
  adminToggleStaffAccountActiveAction,
  adminUpdateCodDeliveryAndSettlementAction,
  adminUpdateCodSettingsAction,
  adminUpdateLowStockThresholdAction,
  adminUpdateOrderFulfillmentAction,
  adminUpdateOrderStatusAction,
  adminUpdateProductAction,
  adminUpsertCustomerAction,
  adminUpsertStaffAccountAction,
  adminVerifyWompiMerchantAccountAction,
  getAdminDashboardSnapshotAction,
  logoutAdminAction,
  switchAdminRoleAction,
} from "@/app/actions/commerce";
import type { AutomationExecutionStep } from "@/lib/commerce/automation";
import type { WompiMerchantAccountInfo } from "@/lib/commerce/payments";
import {
  BUSINESS_LINE_LABELS,
  type BusinessLine,
  type CodCarrierSettlementStatus,
  type CodDeliveryLifecycleStatus,
  type OrderFulfillmentLifecycleStatus,
  type ShipmentStatus,
  type UserRole,
} from "@/lib/commerce/types";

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
  | "settings";

type Snapshot = Awaited<ReturnType<typeof getAdminDashboardSnapshotAction>>;

const NAV_ITEMS: Array<{ id: AdminSection; label: string; badgeKey?: string }> = [
  { id: "dashboard", label: "Panel de Control" },
  { id: "orders", label: "Pedidos y Ventas" },
  { id: "payments", label: "Monitoreo Pagos Wompi" },
  { id: "abandoned_carts", label: "Carritos Abandonados" },
  { id: "products", label: "Productos y Kits BOM" },
  { id: "inventory", label: "Inventario y Ledger" },
  { id: "warehouses", label: "Bodegas y Traslados" },
  { id: "purchasing", label: "Compras y Proveedores" },
  { id: "customers", label: "Clientes y CRM" },
  { id: "reviews", label: "Reseñas de Clientes" },
  { id: "shipping", label: "Envíos y Logística" },
  { id: "returns", label: "Devoluciones (RMA)" },
  { id: "discounts", label: "Descuentos" },
  { id: "analytics", label: "Analítica y BI" },
  { id: "settings", label: "Seguridad, RBAC y Auditoría" },
];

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
  const escapeCell = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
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
  const [section, setSection] = useState<AdminSection>(initialSection);
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [liveConnected, setLiveConnected] = useState(true);
  const [lastRealtimeEvent, setLastRealtimeEvent] = useState<string | null>(null);
  const [automationSteps, setAutomationSteps] = useState<AutomationExecutionStep[]>([]);
  const [wompiMerchantInfo, setWompiMerchantInfo] = useState<WompiMerchantAccountInfo | null>(null);
  const [wompiPubInput, setWompiPubInput] = useState("pub_prod_2F6JqqDcHAHMkKtTyP2VO3F8KvIIN2u1");
  const [wompiPrvInput, setWompiPrvInput] = useState("");
  const [wompiIntegrityInput, setWompiIntegrityInput] = useState("");
  const [wompiEventsInput, setWompiEventsInput] = useState("");
  const [mpAccessTokenInput, setMpAccessTokenInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState<string>("ALL");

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
    "/images/products/quavite-chrome-1.webp",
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
  const custCompany = "";
  const [custCity, setCustCity] = useState("Bogotá D.C.");
  const custAddr = "";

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

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const refreshSnapshot = () => {
    startTransition(async () => {
      try {
        const fresh = await getAdminDashboardSnapshotAction();
        setData(fresh);
      } catch (err) {
        showToast("err", err instanceof Error ? err.message : "Error actualizando datos.");
      }
    });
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
              `${json.latest.event} (${new Date(json.latest.timestamp).toLocaleTimeString("es-CO")})`,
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
    return () => {
      active = false;
      window.clearInterval(timer);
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

  return (
    <div className="min-h-dvh bg-[#F8FAFC] pt-[var(--header-h)] text-[#0F172A]">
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

      <div className="flex min-h-[calc(100dvh-var(--header-h))] flex-col lg:flex-row">
        {/* Sidebar Administrativo (#0F172A Dark Navy) */}
        <aside className="w-full shrink-0 bg-[#0F172A] text-white lg:w-68">
          <div className="border-b border-slate-800 p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#10B981]">
                  VIDECOL ENTERPRISE OS
                </p>
                <h1 className="mt-0.5 text-base font-bold tracking-tight text-white">
                  Centro de Operaciones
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
                {liveConnected ? "En Vivo" : "Sincronizando"}
              </span>
            </div>

            <div className="mt-3 rounded-lg bg-slate-900/90 p-2.5 text-[11px] text-slate-300">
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
                className="mt-2 w-full rounded bg-red-500/20 py-1 text-center font-mono text-[10px] font-semibold text-red-300 hover:bg-red-500/30"
              >
                🔒 Bloquear / Cerrar Sesión Segura
              </button>
            </div>
          </div>

          <nav aria-label="Menú Administrativo" className="p-3">
            <ul className="flex gap-1 overflow-x-auto lg:flex-col">
              {NAV_ITEMS.map((item) => {
                const active = section === item.id;
                return (
                  <li key={item.id} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => setSection(item.id)}
                      className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                        active
                          ? "bg-[#047857] text-white shadow-sm"
                          : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.id === "orders" && (
                        <span className="ml-2 rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-200">
                          {data.orders.length}
                        </span>
                      )}
                      {item.id === "reviews" && (
                        <span className="ml-2 rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                          {(data.reviews ?? []).length}
                        </span>
                      )}
                      {item.id === "shipping" && (
                        <span className="ml-2 rounded-full bg-cyan-500/20 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                          {data.shipments.length}
                        </span>
                      )}
                      {item.id === "inventory" && data.analytics.lowStockCount > 0 && (
                        <span className="ml-2 rounded-full bg-amber-500/25 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                          {data.analytics.lowStockCount} alerta
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="hidden border-t border-slate-800 p-4 text-[11px] text-slate-400 lg:block">
            <p className="font-semibold text-slate-200">Accesos Rápidos</p>
            <div className="mt-2 flex flex-col gap-1.5">
              <Link href="/products" className="hover:text-white">
                ↗ Ver Tienda Pública (/products)
              </Link>
              <Link href="/checkout" className="hover:text-white">
                ↗ Ir al Checkout COP (/checkout)
              </Link>
              <Link href="/rastrear" className="hover:text-white">
                ↗ Portal Público de Rastreo (/rastrear)
              </Link>
            </div>
          </div>
        </aside>

        {/* Área Principal de Trabajo (min-w-0 evita desbordamiento horizontal en móvil 320px–430px) */}
        <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {/* Barra superior de estado operativo */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#047857]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#047857]">
                  COLOMBIA · COP
                </span>
                {lastRealtimeEvent && (
                  <span className="rounded bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-700">
                    Último evento tiempo real: {lastRealtimeEvent}
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">
                {NAV_ITEMS.find((n) => n.id === section)?.label}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar SKU, pedido, cliente, guía..."
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-[#047857] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={refreshSnapshot}
                disabled={isPending}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {isPending ? "Sincronizando..." : "↻ Actualizar"}
              </button>
            </div>
          </div>

          {/* ================================================================
              SELECTOR GLOBAL DE LÍNEA DE NEGOCIO (3 VISTAS: GENERAL, FILTROS DE AGUA, PRODUCTOS ECOLÓGICOS)
              + FILTROS DE FECHA, PRODUCTO, CATEGORÍA, ESTADO DE PAGO Y LOGÍSTICA
             ================================================================ */}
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
                    { id: "ECOLOGICAL_PRODUCTS", label: "🌱 Productos ecológicos" },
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
                          ? "bg-[#047857] text-white shadow-xs"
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
                    <p className="mt-1 font-mono text-base font-bold text-[#047857]">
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

                  <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5] p-3">
                    <span className="text-[11px] font-semibold text-[#047857]">
                      Recaudos Contra Entrega Confirmados
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#047857]">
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
                    <p className="mt-1 font-mono text-sm font-bold text-[#047857]">
                      {cop(activeLineMetrics.codMetrics?.codSettledToMerchantCop ?? 0)}
                    </p>
                    <p className="text-[10px] text-emerald-800">
                      Conciliado en cuenta bancaria de VIDECOL SAS
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  <strong>Nota Metodológica (Pedidos Mixtos y Costeo):</strong> Cada pedido se contabiliza una sola vez en la vista <strong>General</strong>. Un pedido que combina productos de <em>Filtros de agua</em> y <em>Productos ecológicos</em> aparece en ambas vistas filtradas atribuyendo exactamente los ingresos, cantidades, costos (Costo Promedio Ponderado), descuentos prorrateados y reembolsos de los artículos de su propia línea.
                </p>
              </div>
            )}
          </div>

          {/* ================================================================
              1. RESUMEN DE VENTAS Y ESTADO OPERATIVO EN TIEMPO REAL
             ================================================================ */}
          {section === "dashboard" && (
            <div className="space-y-6">
              {/* Sales Overview KPI Cards (100% Real Verified Data) */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <span className="text-xs font-medium text-slate-500">
                    Ventas Verificadas (COP)
                  </span>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    {cop(data.analytics.netSalesCop)}
                  </p>
                  <p className="mt-1 text-xs text-emerald-600">
                    Unidades Vendidas: {data.analytics.totalUnitsSold} uds · AOV:{" "}
                    {cop(data.analytics.averageOrderValueCop)}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <span className="text-xs font-medium text-slate-500">
                    Pedidos Completados (Pagos Aprobados)
                  </span>
                  <p className="mt-2 text-2xl font-bold text-emerald-700">
                    {data.analytics.paidOrdersCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Total Pedidos Registrados: {data.analytics.totalOrders}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <span className="text-xs font-medium text-slate-500">
                    Pedidos Pendientes
                  </span>
                  <p className="mt-2 text-2xl font-bold text-amber-600">
                    {data.analytics.pendingOrdersCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Carritos Abandonados Detectados:{" "}
                    {data.analytics.abandonedCartAnalytics.abandonedCartsDetected}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <span className="text-xs font-medium text-slate-500">
                    Pagos Fallidos / Expirados
                  </span>
                  <p className="mt-2 text-2xl font-bold text-red-600">
                    {data.analytics.failedPaymentsCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Webhooks Rechazados: {data.analytics.paymentStats.failedWebhooksCount}
                  </p>
                </div>
              </div>

              {/* Resumen de Stock Actual vs. Unidades Vendidas y Últimos Pedidos */}
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      Stock Actual vs. Unidades Vendidas (Sincronización Automática)
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection("inventory")}
                      className="text-xs font-semibold text-[#047857] hover:underline"
                    >
                      Gestionar Inventario →
                    </button>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="pb-2.5 font-semibold">SKU</th>
                          <th className="pb-2.5 text-right font-semibold">Stock Disponible</th>
                          <th className="pb-2.5 text-right font-semibold">Comprometido / Reservado</th>
                          <th className="pb-2.5 text-right font-semibold">Unidades Vendidas</th>
                          <th className="pb-2.5 text-right font-semibold">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {allPhysicalVariants
                          .filter((v) => !v.isBundle)
                          .map((v) => {
                            const skuLevels = data.inventoryLevels.filter((l) => l.sku === v.sku);
                            const avail = skuLevels.reduce((s, l) => s + l.available, 0);
                            const comm = skuLevels.reduce(
                              (s, l) => s + l.committed + l.reserved,
                              0,
                            );
                            const soldRow = data.analytics.salesBySku.find((s) => s.sku === v.sku);
                            const soldUnits = soldRow?.unitsSold ?? 0;
                            return (
                              <tr key={v.id}>
                                <td className="py-3 font-medium text-slate-900">
                                  <span className="font-mono text-[11px] font-bold text-[#047857]">
                                    {v.sku}
                                  </span>
                                  <span className="block text-[11px] text-slate-500">
                                    {v.label.replace(`[${v.sku}] `, "")}
                                  </span>
                                </td>
                                <td className="py-3 text-right font-mono font-bold text-emerald-700">
                                  {avail} uds
                                </td>
                                <td className="py-3 text-right font-mono text-blue-700">
                                  {comm} uds
                                </td>
                                <td className="py-3 text-right font-mono font-bold text-slate-900">
                                  {soldUnits} uds
                                </td>
                                <td className="py-3 text-right">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      avail === 0
                                        ? "bg-red-100 text-red-800"
                                        : avail <= 15
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-emerald-100 text-emerald-800"
                                    }`}
                                  >
                                    {avail === 0 ? "AGOTADO" : avail <= 15 ? "STOCK BAJO" : "EN STOCK"}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      Últimos Pedidos y Notificaciones Reales
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection("orders")}
                      className="text-xs font-semibold text-[#047857] hover:underline"
                    >
                      Ver Pedidos ({data.orders.length}) →
                    </button>
                  </div>

                  {data.orders.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                      <p className="font-semibold text-slate-700">0 pedidos de prueba / 0 datos ficticios</p>
                      <p className="mt-1">
                        El sistema se encuentra en estado limpio de producción. Cada compra confirmada vía Wompi aparecerá aquí en tiempo real y descontará automáticamente las unidades vendidas.
                      </p>
                    </div>
                  ) : (
                    <ul className="mt-4 space-y-2.5">
                      {data.orders.slice(0, 5).map((o) => (
                        <li
                          key={o.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                        >
                          <div>
                            <span className="font-mono font-bold text-[#047857]">
                              {o.orderNumber}
                            </span>{" "}
                            · <span className="font-semibold text-slate-900">{o.customerName}</span>
                            <div className="text-[11px] text-slate-500">
                              Pago: {(o.paymentLifecycleStatus ?? o.paymentStatus).toUpperCase()} ·
                              Cumplimiento:{" "}
                              {(o.fulfillmentLifecycleStatus ?? o.fulfillmentStatus).toUpperCase()}
                            </div>
                          </div>
                          <span className="font-mono font-bold text-slate-900">
                            {cop(o.total)}
                          </span>
                        </li>
                      ))}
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
                    Gestión de Pedidos Online, Mayoristas (B2B) y Cotizaciones
                  </h3>
                  <p className="text-xs text-slate-500">
                    Estados de pedido, pago y cumplimiento (fulfillment) desacoplados con precios históricos inmutables.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      "pedidos-quavite.csv",
                      [
                        "Referencia",
                        "Fecha",
                        "Cliente",
                        "Documento",
                        "Ciudad",
                        "Estado Pedido",
                        "Estado Pago",
                        "Estado Envío",
                        "Total COP",
                      ],
                      data.orders.map((o) => [
                        o.orderNumber,
                        o.createdAt,
                        o.customerName,
                        o.customerDocument,
                        o.shippingAddress.city,
                        o.status,
                        o.paymentStatus,
                        o.fulfillmentStatus,
                        o.total,
                      ]),
                    )
                  }
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  ↓ Exportar Pedidos CSV
                </button>
              </div>

              {/* Configuración Global de Contra Entrega (Coordinadora) y Controles de Pedidos Rechazados */}
              <div className="rounded-2xl border border-emerald-700/25 bg-emerald-50/40 p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#047857] px-2.5 py-0.5 text-[11px] font-bold text-white">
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
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-2xs">
                      <input
                        type="checkbox"
                        checked={data.codSettings?.allowFullCodWithoutAdvance ?? true}
                        onChange={(e) => {
                          const nextVal = e.target.checked;
                          startTransition(async () => {
                            try {
                              await adminUpdateCodSettingsAction({
                                allowFullCodWithoutAdvance: nextVal,
                              });
                              await refreshSnapshot();
                              showToast(
                                "ok",
                                nextVal
                                  ? "Habilitado Pago Contra Entrega total sin anticipo de envío."
                                  : "Ahora todos los pedidos Contra Entrega requieren pagar el envío por adelantado.",
                              );
                            } catch (err) {
                              showToast("err", err instanceof Error ? err.message : "Error");
                            }
                          });
                        }}
                        className="size-4 accent-[#047857]"
                      />
                      <span>Permitir Contra Entrega total sin anticipo</span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                {data.orders
                  .filter(
                    (o) =>
                      !searchQuery.trim() ||
                      `${o.orderNumber} ${o.customerName} ${o.customerEmail} ${o.shippingAddress.city}`
                        .toLowerCase()
                        .includes(searchQuery.toLowerCase()),
                  )
                  .map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#047857]">
                              {ord.orderNumber}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                              Estado: {ord.status.toUpperCase()}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                ord.paymentStatus === "paid"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : ord.paymentProvider === "CASH_ON_DELIVERY"
                                    ? "bg-blue-100 text-blue-900"
                                    : ord.paymentStatus === "failed" || ord.paymentStatus === "expired"
                                      ? "bg-red-100 text-red-800"
                                      : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {ord.paymentProvider === "CASH_ON_DELIVERY" && ord.paymentStatus !== "paid"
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
                                              ord.paymentProvider === "CASH_ON_DELIVERY"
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
                                        ? "border-[#047857] bg-[#047857] text-white"
                                        : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                    }`}
                                  >
                                    → {fStage}
                                  </button>
                                ),
                              )}
                            {ord.paymentStatus === "pending" && ord.status !== "cancelled" && (
                              <button
                                type="button"
                                onClick={() =>
                                  startTransition(async () => {
                                    try {
                                      await adminUpdateOrderStatusAction({
                                        orderId: ord.id,
                                        action: "CONFIRM_PAYMENT",
                                      });
                                      await refreshSnapshot();
                                      showToast(
                                        "ok",
                                        ord.paymentProvider === "CASH_ON_DELIVERY"
                                          ? `Recaudo Contra Entrega confirmado para ${ord.orderNumber}.`
                                          : `Pago confirmado para ${ord.orderNumber}. Stock pasó de Reservado a Comprometido.`,
                                      );
                                    } catch (e) {
                                      showToast("err", e instanceof Error ? e.message : "Error");
                                    }
                                  })
                                }
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                {ord.paymentProvider === "CASH_ON_DELIVERY"
                                  ? "✓ Confirmar Recaudo Contra Entrega"
                                  : "✓ Confirmar Pago"}
                              </button>
                            )}

                            {ord.fulfillmentStatus !== "fulfilled" &&
                              ord.status !== "cancelled" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShpOrderId(ord.id);
                                    setSection("shipping");
                                  }}
                                  className="rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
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
                                        await adminUpdateOrderStatusAction({
                                          orderId: ord.id,
                                          action: "CANCEL_ORDER",
                                          reason: "Cancelado por operador administrativo",
                                        });
                                        await refreshSnapshot();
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
                              className="rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065f46]"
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
                              onClick={() =>
                                startTransition(async () => {
                                  try {
                                    await adminDeleteOrderAction(ord.id);
                                    await refreshSnapshot();
                                    showToast("ok", `Pedido ${ord.orderNumber} eliminado y auditado.`);
                                  } catch (e) {
                                    showToast("err", e instanceof Error ? e.message : "Error");
                                  }
                                })
                              }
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
                              Pagado Online: {cop(ord.paidAmountCop ?? (ord.paymentStatus === "paid" ? ord.total : 0))}
                            </span>
                            <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                              Saldo al Recibir: {cop(ord.remainingBalanceOnDeliveryCop ?? 0)}
                            </span>
                          </div>
                        </div>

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
                                  Confirmado: {new Date(ord.codControl.confirmedAt).toLocaleString("es-CO")} ({ord.codControl.confirmedBy})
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
                                  className="rounded bg-[#047857] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#065f46]"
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
                                        ? "border-[#047857] bg-[#047857] text-white"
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
                                        ? "border-[#047857] bg-[#047857] text-white"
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
                  ))}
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

                {/* Formulario Directo para Pegar las 4 Llaves desde comercios.wompi.co */}
                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold text-slate-900">
                    Conectar Tus 4 Llaves de Wompi (Desde &ldquo;Desarrollo: Programadores&rdquo; en comercios.wompi.co)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Tu Llave Pública de <strong>VIDECOL PRODUCTOS ECOLÓGICOS SAS (NIT 901674642)</strong> ya está detectada. Haz clic en el botón <strong>&ldquo;Mostrar&rdquo;</strong> en tu pantalla de Wompi para copiar y pegar los otros 3 valores:
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        1. Llave Pública (pub_prod_...)
                      </label>
                      <input
                        value={wompiPubInput}
                        onChange={(e) => setWompiPubInput(e.target.value)}
                        placeholder="pub_prod_..."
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
                        placeholder="Haz clic en Mostrar en Wompi y pégala"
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
                        placeholder="Haz clic en Mostrar en Integridad y pégalo"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        4. Secreto Eventos Wompi (prod_events_...)
                      </label>
                      <input
                        type="password"
                        value={wompiEventsInput}
                        onChange={(e) => setWompiEventsInput(e.target.value)}
                        placeholder="Haz clic en Mostrar en Eventos y pégalo"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        5. Mercado Pago / Mercado Libre Access Token (APP_USR-...) — Opcional
                      </label>
                      <input
                        type="password"
                        value={mpAccessTokenInput}
                        onChange={(e) => setMpAccessTokenInput(e.target.value)}
                        placeholder="APP_USR-xxxxxxxxxxxxxxxxxxxxxxxx (Desde mercadopago.com.co/developers/panel/app)"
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
                      className="rounded-xl bg-[#047857] px-4 py-2 text-xs font-bold text-white hover:bg-[#065F46]"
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
                          <td className="py-3 font-mono font-bold text-[#047857]">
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
                                    className="rounded bg-[#047857] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#065F46]"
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
                  <table className="w-full text-left text-xs">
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
                            {new Date(wh.receivedAt).toLocaleString("es-CO")}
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
                  className="rounded-xl bg-[#047857] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#065F46]"
                >
                  ✉ Ejecutar Secuencia de Recuperación Ahora
                </button>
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
                  <p className="mt-1 text-2xl font-bold text-[#047857]">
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
                  <table className="w-full text-left text-xs">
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
              3. PRODUCTOS, VARIANTES, PERSONALIZADOR DE TARJETA Y KITS BOM
             ================================================================ */}
          {section === "products" && (
            <div className="space-y-6">
              {/* Flujo Administrador: Crear Producto, Subir/Reordenar Imágenes, Personalizar Tarjeta Cuadrada y Guardar Borrador o Publicar */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Crear Nuevo Producto VIDECOL (Con Vista Previa de Tarjeta Cuadrada en Tiempo Real)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Asigna línea de negocio, categoría independiente, presentación individual o pack con conversión automática, sube/reordena imágenes sin recortes (object-fit: contain) y guarda como Borrador o Publica.
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-6 lg:grid-cols-12">
                  {/* Columna Izquierda: Formulario de Producto y Configuración */}
                  <div className="space-y-4 lg:col-span-8">
                    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Línea de Negocio *
                        </label>
                        <select
                          value={prodBusinessLine}
                          onChange={(e) => {
                            const nextLine = e.target.value as BusinessLine;
                            setProdBusinessLine(nextLine);
                            if (nextLine === "ECOLOGICAL_PRODUCTS") {
                              setProdPrefix("ECO");
                              setProdCategory("Vasos y Bebidas");
                              setProdPresentation("Paquete x 50 Unidades");
                              setProdStockUnit("paquete x 50 uds");
                              setProdCardBg("#ECFDF5");
                              setProdImages(["/images/products/eco-vasos-bagazo.svg"]);
                              setProdIsCompostable(true);
                            } else {
                              setProdPrefix("FIL");
                              setProdCategory("Sistemas de Grifo");
                              setProdPresentation("Kit Individual (Filtro + Cartucho)");
                              setProdStockUnit("unidad");
                              setProdCardBg("#F4F8FB");
                              setProdImages(["/images/products/quavite-chrome-1.webp"]);
                              setProdIsCompostable(false);
                            }
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
                        >
                          <option value="WATER_FILTERS">💧 Filtros de agua</option>
                          <option value="ECOLOGICAL_PRODUCTS">🌱 Productos ecológicos</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Prefijo Referencia
                        </label>
                        <select
                          value={prodPrefix}
                          onChange={(e) =>
                            setProdPrefix(e.target.value as "FIL" | "CAR" | "KIT" | "ECO")
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        >
                          <option value="FIL">FIL-XXX (Purificador / Grifo)</option>
                          <option value="CAR">CAR-XXX (Cartucho / Recambio)</option>
                          <option value="KIT">KIT-XXX (Kit / Pack Purificación)</option>
                          <option value="ECO">ECO-XXX (Producto Ecológico / Compostable)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Categoría (Independiente) *
                        </label>
                        <input
                          value={prodCategory}
                          onChange={(e) => setProdCategory(e.target.value)}
                          placeholder="Ej. Vasos, Platos, Contenedores, Cubiertos, Bolsas..."
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700">
                          Nombre del Producto *
                        </label>
                        <input
                          value={prodTitle}
                          onChange={(e) => setProdTitle(e.target.value)}
                          placeholder="Ej. Vasos Ecológicos Compostables en Bagazo 12 oz"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          SKU Comercial Único *
                        </label>
                        <input
                          value={prodSku}
                          onChange={(e) => setProdSku(e.target.value.toUpperCase())}
                          placeholder="Ej. ECO-005-P50"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Presentación Base *
                        </label>
                        <input
                          value={prodPresentation}
                          onChange={(e) => setProdPresentation(e.target.value)}
                          placeholder="Ej. Paquete x 50 Unidades"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Unidad de Stock Base
                        </label>
                        <input
                          value={prodStockUnit}
                          onChange={(e) => setProdStockUnit(e.target.value)}
                          placeholder="Ej. paquete x 50 uds, unidad..."
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Costo Unitario Base (COP)
                        </label>
                        <input
                          type="number"
                          value={prodCost}
                          onChange={(e) => setProdCost(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Precio Venta Base (COP) *
                        </label>
                        <input
                          type="number"
                          value={prodPrice}
                          onChange={(e) => setProdPrice(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Stock Inicial (BOG-01)
                        </label>
                        <input
                          type="number"
                          value={prodInitialStock}
                          onChange={(e) => setProdInitialStock(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Alerta Stock Bajo (Umbral)
                        </label>
                        <input
                          type="number"
                          value={prodReorderPoint}
                          onChange={(e) => setProdReorderPoint(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-slate-700">
                          Descripción Comercial y Técnica
                        </label>
                        <input
                          value={prodDescription}
                          onChange={(e) => setProdDescription(e.target.value)}
                          placeholder="Describe características, materiales y beneficios del producto..."
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    {/* Conversión Explícita de Pack / Caja Mayorista Opcional */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-800">
                        <input
                          type="checkbox"
                          checked={prodHasPackVariant}
                          onChange={(e) => setProdHasPackVariant(e.target.checked)}
                        />
                        <span>
                          Agregar Presentación en Pack / Caja con Conversión Automática de Unidades
                        </span>
                      </label>
                      {prodHasPackVariant && (
                        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              SKU del Pack *
                            </label>
                            <input
                              value={prodPackSku}
                              onChange={(e) => setProdPackSku(e.target.value.toUpperCase())}
                              placeholder="Ej. ECO-005-C10"
                              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Nombre del Pack
                            </label>
                            <input
                              value={prodPackTitle}
                              onChange={(e) => setProdPackTitle(e.target.value)}
                              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Unidades Base por Pack
                            </label>
                            <input
                              type="number"
                              min={2}
                              value={prodPackUnits}
                              onChange={(e) => setProdPackUnits(Number(e.target.value))}
                              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Precio Pack (COP)
                            </label>
                            <input
                              type="number"
                              value={prodPackPrice}
                              onChange={(e) => setProdPackPrice(Number(e.target.value))}
                              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Gestión de Imágenes (Subir archivo local o URL + Reordenar) & Ajustes de Tarjeta */}
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                        <p className="text-xs font-bold text-slate-800">
                          Imágenes del Producto (Subir y Reordenar)
                        </p>
                        <div className="mt-2 flex gap-2">
                          <input
                            value={newImageUrlInput}
                            onChange={(e) => setNewImageUrlInput(e.target.value)}
                            placeholder="Pegar URL de imagen o ruta /images/..."
                            className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!newImageUrlInput.trim()) return;
                              setProdImages((prev) => [...prev, newImageUrlInput.trim()]);
                              setNewImageUrlInput("");
                            }}
                            className="rounded bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            + URL
                          </button>
                          <label className="cursor-pointer rounded bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065f46]">
                            Subir Foto
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === "string") {
                                    setProdImages((prev) => [reader.result as string, ...prev]);
                                  }
                                };
                                reader.readAsDataURL(file);
                              }}
                            />
                          </label>
                        </div>

                        <ul className="mt-2.5 space-y-1.5">
                          {prodImages.map((imgUrl, idx) => (
                            <li
                              key={`${imgUrl.slice(0, 24)}-${idx}`}
                              className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px]"
                            >
                              <span className="truncate font-mono text-slate-600">
                                #{idx + 1}: {imgUrl.startsWith("data:") ? "Imagen subida local" : imgUrl}
                              </span>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() =>
                                    setProdImages((prev) => {
                                      const copy = [...prev];
                                      const tmp = copy[idx - 1];
                                      copy[idx - 1] = copy[idx];
                                      copy[idx] = tmp;
                                      return copy;
                                    })
                                  }
                                  className="rounded border px-1.5 py-0.5 disabled:opacity-40"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === prodImages.length - 1}
                                  onClick={() =>
                                    setProdImages((prev) => {
                                      const copy = [...prev];
                                      const tmp = copy[idx + 1];
                                      copy[idx + 1] = copy[idx];
                                      copy[idx] = tmp;
                                      return copy;
                                    })
                                  }
                                  className="rounded border px-1.5 py-0.5 disabled:opacity-40"
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  disabled={prodImages.length <= 1}
                                  onClick={() =>
                                    setProdImages((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="rounded border border-red-200 px-1.5 py-0.5 text-red-600 disabled:opacity-40"
                                >
                                  ×
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                        <p className="text-xs font-bold text-slate-800">
                          Apariencia de Tarjeta Cuadrada y Compostabilidad
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-semibold text-slate-600">Fondo:</span>
                          {[
                            { hex: "#ECFDF5", name: "Verde VIDECOL" },
                            { hex: "#F0FDF4", name: "Menta Suave" },
                            { hex: "#FFFFFF", name: "Blanco Puro" },
                            { hex: "#F4F8FB", name: "Cristal Agua" },
                            { hex: "#FEF3C7", name: "Kraft Natural" },
                          ].map((preset) => (
                            <button
                              key={preset.hex}
                              type="button"
                              onClick={() => setProdCardBg(preset.hex)}
                              style={{ backgroundColor: preset.hex }}
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                                prodCardBg === preset.hex
                                  ? "border-emerald-700 ring-2 ring-emerald-500/40"
                                  : "border-slate-300"
                              }`}
                            >
                              {preset.name}
                            </button>
                          ))}
                          <input
                            type="color"
                            value={prodCardBg}
                            onChange={(e) => setProdCardBg(e.target.value)}
                            aria-label="Color de fondo personalizado"
                            className="h-6 w-8 cursor-pointer rounded border border-slate-300"
                          />
                        </div>

                        <div className="mt-2.5 grid grid-cols-3 gap-2 text-[11px]">
                          <div>
                            <label className="block text-slate-600">
                              Escala ({prodCardScale.toFixed(2)}x)
                            </label>
                            <input
                              type="range"
                              min={0.75}
                              max={1.3}
                              step={0.05}
                              value={prodCardScale}
                              onChange={(e) => setProdCardScale(Number(e.target.value))}
                              className="w-full"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-600">Pos. X ({prodCardPosX}%)</label>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={prodCardPosX}
                              onChange={(e) => setProdCardPosX(Number(e.target.value))}
                              className="w-full"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-600">Pos. Y ({prodCardPosY}%)</label>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={prodCardPosY}
                              onChange={(e) => setProdCardPosY(Number(e.target.value))}
                              className="w-full"
                            />
                          </div>
                        </div>

                        <div className="mt-2.5 border-t border-slate-200 pt-2">
                          <label className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                            <input
                              type="checkbox"
                              checked={prodIsCompostable}
                              onChange={(e) => setProdIsCompostable(e.target.checked)}
                            />
                            <span>Mostrar certificación de compostabilidad verificada</span>
                          </label>
                          {prodIsCompostable && (
                            <input
                              value={prodCertStandard}
                              onChange={(e) => setProdCertStandard(e.target.value)}
                              placeholder="Ej. ASTM D6400 / EN 13432 · 100% Compostable"
                              className="mt-1.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Botones: Guardar como Borrador (DRAFT) o Publicar en Tienda (ACTIVE) */}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            try {
                              const created = await adminCreateProductAction({
                                prefix: prodPrefix,
                                businessLine: prodBusinessLine,
                                title: prodTitle,
                                description:
                                  prodDescription ||
                                  "Producto oficial VIDECOL PRODUCTOS ECOLÓGICOS SAS.",
                                category: prodCategory,
                                presentationTitle: prodPresentation,
                                stockUnitLabel: prodStockUnit,
                                status: "ACTIVE",
                                sku: prodSku,
                                purchaseCost: prodCost,
                                sellingPrice: prodPrice,
                                compareAtPrice: prodComparePrice > 0 ? prodComparePrice : null,
                                initialWarehouseId: "wh-bog-01",
                                initialStock: prodInitialStock,
                                reorderPoint: prodReorderPoint,
                                images: prodImages.map((url) => ({ url, altText: prodTitle })),
                                cardConfig: {
                                  backgroundColor: prodCardBg,
                                  imageScale: prodCardScale,
                                  imagePositionX: prodCardPosX,
                                  imagePositionY: prodCardPosY,
                                  objectFit: "contain",
                                },
                                sustainability: prodIsCompostable
                                  ? {
                                      isCompostable: true,
                                      compostabilityType: "INDUSTRIAL_COMPOSTABLE",
                                      certificationStandard: prodCertStandard,
                                    }
                                  : undefined,
                                packVariants:
                                  prodHasPackVariant && prodPackSku.trim()
                                    ? [
                                        {
                                          sku: prodPackSku.trim(),
                                          title: prodPackTitle,
                                          sellingPrice: prodPackPrice,
                                          purchaseCost:
                                            prodPackCost > 0
                                              ? prodPackCost
                                              : prodCost * prodPackUnits,
                                          unitsPerPack: prodPackUnits,
                                        },
                                      ]
                                    : undefined,
                              });
                              setProdTitle("");
                              setProdSku("");
                              setProdPackSku("");
                              await refreshSnapshot();
                              showToast(
                                "ok",
                                `Producto ${created.reference} (${BUSINESS_LINE_LABELS[created.businessLine]}) publicado en el catálogo.`,
                              );
                            } catch (e) {
                              showToast(
                                "err",
                                e instanceof Error ? e.message : "Error creando producto",
                              );
                            }
                          })
                        }
                        className="rounded-lg bg-[#047857] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#065f46]"
                      >
                        ✓ Publicar Producto en Tienda
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            try {
                              const created = await adminCreateProductAction({
                                prefix: prodPrefix,
                                businessLine: prodBusinessLine,
                                title: prodTitle,
                                description:
                                  prodDescription ||
                                  "Borrador de producto VIDECOL PRODUCTOS ECOLÓGICOS SAS.",
                                category: prodCategory,
                                presentationTitle: prodPresentation,
                                stockUnitLabel: prodStockUnit,
                                status: "DRAFT",
                                sku: prodSku,
                                purchaseCost: prodCost,
                                sellingPrice: prodPrice,
                                initialWarehouseId: "wh-bog-01",
                                initialStock: prodInitialStock,
                                reorderPoint: prodReorderPoint,
                                images: prodImages.map((url) => ({ url, altText: prodTitle })),
                                cardConfig: {
                                  backgroundColor: prodCardBg,
                                  imageScale: prodCardScale,
                                  imagePositionX: prodCardPosX,
                                  imagePositionY: prodCardPosY,
                                  objectFit: "contain",
                                },
                                sustainability: prodIsCompostable
                                  ? {
                                      isCompostable: true,
                                      compostabilityType: "INDUSTRIAL_COMPOSTABLE",
                                      certificationStandard: prodCertStandard,
                                    }
                                  : undefined,
                              });
                              setProdTitle("");
                              setProdSku("");
                              await refreshSnapshot();
                              showToast(
                                "ok",
                                `Producto ${created.reference} guardado como BORRADOR (no visible en tienda pública hasta publicarlo).`,
                              );
                            } catch (e) {
                              showToast(
                                "err",
                                e instanceof Error ? e.message : "Error guardando borrador",
                              );
                            }
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Guardar como Borrador (DRAFT)
                      </button>
                    </div>
                  </div>

                  {/* Columna Derecha: Vista Previa en Vivo de la Tarjeta Cuadrada (object-fit: contain) */}
                  <div className="lg:col-span-4">
                    <div className="rounded-2xl border border-dashed border-emerald-700/40 bg-slate-50/70 p-4">
                      <p className="mb-2.5 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-[#047857]">
                        Vista Previa de Tarjeta en Vivo (1:1 Cuadrada · Contain)
                      </p>
                      <div className="mx-auto max-w-[290px] rounded-2xl border border-emerald-900/15 bg-white p-3.5 shadow-sm">
                        <div
                          style={{ backgroundColor: prodCardBg }}
                          className="relative aspect-square w-full overflow-hidden rounded-xl border border-emerald-900/10"
                        >
                          <div
                            style={{ transform: `scale(${prodCardScale})` }}
                            className="flex h-full w-full items-center justify-center p-4"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={prodImages[0] || "/images/products/quavite-chrome-1.webp"}
                              alt={prodTitle || "Vista previa"}
                              style={{
                                objectFit: "contain",
                                objectPosition: `${prodCardPosX}% ${prodCardPosY}%`,
                              }}
                              className="h-full w-full"
                            />
                          </div>
                          <div className="absolute inset-x-2.5 top-2.5 flex items-center justify-between">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                prodBusinessLine === "ECOLOGICAL_PRODUCTS"
                                  ? "bg-emerald-700 text-white"
                                  : "bg-white/95 text-slate-900"
                              }`}
                            >
                              {prodBusinessLine === "ECOLOGICAL_PRODUCTS"
                                ? "🌱 Productos ecológicos"
                                : "💧 Filtros de agua"}
                            </span>
                          </div>
                          <div className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-between">
                            <span className="rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              Disponible · {prodInitialStock} en stock
                            </span>
                            <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10px] text-slate-600">
                              {prodCategory || "Categoría"}
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-mono font-bold text-emerald-800">
                              {prodSku || `${prodPrefix}-NUEVO`}
                            </span>
                            <span className="text-emerald-700 font-semibold">
                              Pago Contra Entrega
                            </span>
                          </div>
                          <p className="line-clamp-2 text-sm font-bold text-slate-900">
                            {prodTitle || "Nombre del Producto VIDECOL"}
                          </p>
                          {prodIsCompostable && prodCertStandard.trim() && (
                            <div className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                              ♻️ {prodCertStandard}
                            </div>
                          )}
                          <p className="text-xs text-slate-600">
                            Presentación: <strong>{prodPresentation}</strong>
                          </p>
                          <div className="flex items-baseline justify-between border-t border-slate-100 pt-2">
                            <span className="text-[11px] text-slate-500">Precio COP</span>
                            <span className="font-mono text-base font-bold text-slate-900">
                              {cop(prodPrice)}
                            </span>
                          </div>
                          <div className="mt-2 rounded-full bg-[#047857] py-2 text-center text-xs font-bold text-white">
                            + Agregar al carrito
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tabla de Productos, Variantes y Recetas BOM (Filtrada por Línea de Negocio Seleccionada) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Catálogo Maestro de Productos, Presentaciones y Packs (
                    {activeBusinessLineView === "ALL"
                      ? "Todas las Líneas"
                      : BUSINESS_LINE_LABELS[activeBusinessLineView]}
                    )
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        "catalogo-videcol.csv",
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
                        data.products
                          .filter(
                            (p) =>
                              activeBusinessLineView === "ALL" ||
                              (p.businessLine ?? "WATER_FILTERS") === activeBusinessLineView,
                          )
                          .flatMap((p) =>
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
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    ↓ Exportar Catálogo CSV
                  </button>
                </div>

                <div className="mt-4 space-y-4">
                  {data.products
                    .filter(
                      (p) =>
                        activeBusinessLineView === "ALL" ||
                        (p.businessLine ?? "WATER_FILTERS") === activeBusinessLineView,
                    )
                    .map((prod) => {
                      const bLine = prod.businessLine ?? "WATER_FILTERS";
                      return (
                        <div
                          key={prod.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-[#0F172A] px-2 py-0.5 font-mono text-xs font-bold text-white">
                                {prod.reference}
                              </span>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  bLine === "ECOLOGICAL_PRODUCTS"
                                    ? "bg-emerald-100 text-emerald-900"
                                    : "bg-sky-100 text-sky-900"
                                }`}
                              >
                                {bLine === "ECOLOGICAL_PRODUCTS" ? "🌱 " : "💧 "}
                                {BUSINESS_LINE_LABELS[bLine]}
                              </span>
                              <span
                                className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                                  prod.status === "ACTIVE"
                                    ? "bg-emerald-600 text-white"
                                    : prod.status === "DRAFT"
                                      ? "bg-amber-200 text-amber-900"
                                      : "bg-slate-300 text-slate-800"
                                }`}
                              >
                                {prod.status}
                              </span>
                              <strong className="text-sm text-slate-900">{prod.title}</strong>
                              <span className="text-xs text-slate-500">({prod.category})</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/products/${prod.handle}`}
                                className="text-xs font-semibold text-[#047857] hover:underline"
                              >
                                Ver en Tienda ↗
                              </Link>
                              <button
                                type="button"
                                onClick={() =>
                                  startTransition(async () => {
                                    try {
                                      const nextStatus =
                                        prod.status === "ACTIVE" ? "DRAFT" : "ACTIVE";
                                      await adminUpdateProductAction({
                                        productId: prod.id,
                                        status: nextStatus,
                                      });
                                      await refreshSnapshot();
                                      showToast(
                                        "ok",
                                        `Estado de ${prod.reference} cambiado a ${nextStatus}.`,
                                      );
                                    } catch (e) {
                                      showToast("err", e instanceof Error ? e.message : "Error");
                                    }
                                  })
                                }
                                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                {prod.status === "ACTIVE" ? "Pasar a Borrador" : "✓ Publicar"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startTransition(async () => {
                                    try {
                                      const nextPrice =
                                        (prod.variants[0]?.sellingPrice ?? 189000) + 5000;
                                      await adminUpdateProductAction({
                                        productId: prod.id,
                                        variantId: prod.variants[0]?.id,
                                        sellingPrice: nextPrice,
                                      });
                                      await refreshSnapshot();
                                      showToast(
                                        "ok",
                                        `Precio de ${prod.reference} actualizado a ${cop(nextPrice)} y registrado en Auditoría.`,
                                      );
                                    } catch (e) {
                                      showToast("err", e instanceof Error ? e.message : "Error");
                                    }
                                  })
                                }
                                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                ✎ Ajustar Precio (+5k COP)
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startTransition(async () => {
                                    try {
                                      await adminDeleteProductAction(prod.id);
                                      await refreshSnapshot();
                                      showToast(
                                        "ok",
                                        `Producto ${prod.reference} eliminado y auditado.`,
                                      );
                                    } catch (e) {
                                      showToast("err", e instanceof Error ? e.message : "Error");
                                    }
                                  })
                                }
                                className="rounded border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                              >
                                🗑 Eliminar
                              </button>
                            </div>
                          </div>

                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th className="pb-2">SKU</th>
                              <th className="pb-2">Variante / Presentación</th>
                              <th className="pb-2">Código Barras / GTIN</th>
                              <th className="pb-2 text-right">Costo (COP)</th>
                              <th className="pb-2 text-right">Precio Venta (COP)</th>
                              <th className="pb-2 text-right">Margen</th>
                              <th className="pb-2">Tipo Inventario</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/60">
                            {prod.variants.map((v) => {
                              const bom = prod.bundleComponents.filter(
                                (b) => b.bundleVariantId === v.id,
                              );
                              return (
                                <tr key={v.id}>
                                  <td className="py-2 font-mono font-bold text-slate-900">
                                    {v.sku}
                                  </td>
                                  <td className="py-2">{v.title}</td>
                                  <td className="py-2 font-mono text-slate-500">
                                    {v.barcode ?? "—"}
                                  </td>
                                  <td className="py-2 text-right font-mono">
                                    {cop(v.purchaseCost)}
                                  </td>
                                  <td className="py-2 text-right font-mono font-bold text-slate-900">
                                    {cop(v.sellingPrice)}
                                  </td>
                                  <td className="py-2 text-right font-mono text-emerald-700">
                                    {v.profitMarginPercent}%
                                  </td>
                                  <td className="py-2">
                                    {bom.length > 0 ? (
                                      <span className="rounded bg-purple-100 px-2 py-0.5 text-[10px] font-semibold text-purple-900">
                                        KIT BOM ({bom.map((b) => `${b.quantityRequired}x ${b.componentSku}`).join(" + ")})
                                      </span>
                                    ) : (
                                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                                        Componente Físico Directo
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              4. MOTOR DE INVENTARIO MULTI-ESTADO Y LEDGER INMUTABLE
             ================================================================ */}
          {section === "inventory" && (
            <div className="space-y-6">
              {/* Panel de Ajuste Operativo de Inventario */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Ejecutar Ajuste Operativo de Inventario / Conteo Físico / Control de Calidad
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Cada operación valida la ecuación <code className="font-mono">En Mano = Disponible + Comprometido + No Disponible</code> y genera un registro inmutable <code className="font-mono">MOV-2026-XXXXXX</code>.
                </p>

                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      SKU Físico
                    </label>
                    <select
                      value={adjVariantId}
                      onChange={(e) => setAdjVariantId(e.target.value)}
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
                    <label className="block text-xs font-medium text-slate-700">Bodega</label>
                    <select
                      value={adjWarehouseId}
                      onChange={(e) => setAdjWarehouseId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {data.warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          [{w.code}] {w.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Tipo de Operación
                    </label>
                    <select
                      value={adjOperation}
                      onChange={(e) =>
                        setAdjOperation(e.target.value as typeof adjOperation)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value="ADD_AVAILABLE">Incrementar Disponible (+)</option>
                      <option value="SUBTRACT_AVAILABLE">Descontar Disponible (-)</option>
                      <option value="SET_AVAILABLE">Fijar Cantidad Disponible Exacta</option>
                      <option value="CYCLE_COUNT">Reconciliar Conteo Físico (En Mano)</option>
                      <option value="MARK_DAMAGED">Mover de Disponible a Dañado/Avería</option>
                      <option value="MOVE_TO_QC">Retener en Control de Calidad (QC)</option>
                      <option value="RELEASE_FROM_QC">Liberar de Control de Calidad a Disponible</option>
                      <option value="SET_SAFETY_STOCK">Ajustar Stock de Seguridad Protegido</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">Cantidad</label>
                    <input
                      type="number"
                      value={adjQty}
                      onChange={(e) => setAdjQty(Number(e.target.value))}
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
                            const res = await adminAdjustInventoryAction({
                              variantId: adjVariantId,
                              warehouseId: adjWarehouseId,
                              operation: adjOperation,
                              quantity: adjQty,
                              reason: adjReason,
                            });
                            await refreshSnapshot();
                            showToast(
                              "ok",
                              `Movimiento ${res.movement.reference} registrado. Nuevo disponible: ${res.level.available} uds.`,
                            );
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error en ajuste");
                          }
                        })
                      }
                      className="w-full rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
                    >
                      Aplicar en Ledger
                    </button>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-5">
                    <label className="block text-xs font-medium text-slate-700">
                      Justificación de Auditoría (Inmutable)
                    </label>
                    <input
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Matriz de Inventario Multi-Estado */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Matriz de Inventario por SKU y Bodega
                    </h3>
                    <p className="text-xs text-slate-500">
                      Desglose exacto: En Mano = Disponible + Comprometido + No Disponible (Reservado + Dañado + Control Calidad + Stock Seguridad).
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={selectedWarehouseFilter}
                      onChange={(e) => setSelectedWarehouseFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    >
                      <option value="ALL">Todas las Bodegas</option>
                      {data.warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code} · {w.city}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="pb-2.5">SKU / Línea</th>
                        <th className="pb-2.5">Bodega / Ubicación</th>
                        <th className="pb-2.5 text-right">En Mano</th>
                        <th className="pb-2.5 text-right">Disponible</th>
                        <th className="pb-2.5 text-right">Comprometido</th>
                        <th className="pb-2.5 text-right">Reservado</th>
                        <th className="pb-2.5 text-right">Dañado</th>
                        <th className="pb-2.5 text-right">Umbral Alerta</th>
                        <th className="pb-2.5 text-right">Costo Unit. (WAC)</th>
                        <th className="pb-2.5 text-right">Entrante (PO/TRF)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredLevels.map((l) => {
                        const wh = data.warehouses.find((w) => w.id === l.warehouseId);
                        const prod = data.products.find((p) => p.id === l.productId);
                        const bLine = prod?.businessLine ?? "WATER_FILTERS";
                        const isLow = l.available <= l.reorderPoint;
                        return (
                          <tr key={l.id}>
                            <td className="py-3 font-mono font-bold text-slate-900">
                              <span>{l.sku}</span>
                              <span
                                className={`ml-1.5 rounded px-1.5 py-0.5 font-sans text-[10px] font-bold ${
                                  bLine === "ECOLOGICAL_PRODUCTS"
                                    ? "bg-emerald-100 text-emerald-900"
                                    : "bg-sky-100 text-sky-900"
                                }`}
                              >
                                {BUSINESS_LINE_LABELS[bLine]}
                              </span>
                            </td>
                            <td className="py-3">
                              <span className="font-mono font-semibold text-[#047857]">
                                {wh?.code ?? l.warehouseId}
                              </span>{" "}
                              <span className="text-slate-400">({l.locationCode})</span>
                            </td>
                            <td className="py-3 text-right font-mono font-bold text-slate-900">
                              {l.onHand}
                            </td>
                            <td className="py-3 text-right font-mono">
                              <span
                                className={`rounded px-2 py-0.5 font-bold ${
                                  l.available === 0
                                    ? "bg-red-100 text-red-800"
                                    : isLow
                                      ? "bg-amber-100 text-amber-900"
                                      : "bg-emerald-100 text-emerald-900"
                                }`}
                              >
                                {l.available}
                              </span>
                            </td>
                            <td className="py-3 text-right font-mono text-blue-700">
                              {l.committed}
                            </td>
                            <td className="py-3 text-right font-mono text-purple-700">
                              {l.reserved}
                            </td>
                            <td className="py-3 text-right font-mono text-red-700">
                              {l.damaged}
                            </td>
                            <td className="py-3 text-right font-mono text-slate-700">
                              <div className="inline-flex items-center gap-1">
                                <span>≤ {l.reorderPoint}</span>
                                <button
                                  type="button"
                                  title="Ajustar umbral de alerta de stock bajo (+5)"
                                  onClick={() =>
                                    startTransition(async () => {
                                      try {
                                        const nextThreshold =
                                          l.reorderPoint >= 50 ? 10 : l.reorderPoint + 5;
                                        await adminUpdateLowStockThresholdAction({
                                          variantId: l.variantId,
                                          warehouseId: l.warehouseId,
                                          reorderPoint: nextThreshold,
                                        });
                                        await refreshSnapshot();
                                        showToast(
                                          "ok",
                                          `Umbral de stock bajo para ${l.sku} actualizado a ${nextThreshold} uds.`,
                                        );
                                      } catch (e) {
                                        showToast("err", e instanceof Error ? e.message : "Error");
                                      }
                                    })
                                  }
                                  className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] hover:bg-slate-50"
                                >
                                  ✎
                                </button>
                              </div>
                            </td>
                            <td className="py-3 text-right font-mono text-slate-700">
                              {cop(l.unitCost)}
                            </td>
                            <td className="py-3 text-right font-mono font-semibold text-cyan-700">
                              +{l.incoming}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Ledger Inmutable de Movimientos de Inventario */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Libro Mayor Inmutable de Movimientos de Inventario (Kardex / Audit Trail)
                </h3>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="pb-2">Referencia</th>
                        <th className="pb-2">Fecha / Hora</th>
                        <th className="pb-2">SKU</th>
                        <th className="pb-2">Bodega</th>
                        <th className="pb-2">Categoría</th>
                        <th className="pb-2 text-right">Delta</th>
                        <th className="pb-2 text-right">Disp. Ant → Nuevo</th>
                        <th className="pb-2">Motivo y Documento</th>
                        <th className="pb-2">Responsable</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.inventoryMovements.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2.5 font-mono font-bold text-[#047857]">
                            {m.reference}
                          </td>
                          <td className="py-2.5 font-mono text-[11px] text-slate-500">
                            {new Date(m.timestamp).toLocaleString("es-CO")}
                          </td>
                          <td className="py-2.5 font-mono font-semibold">{m.sku}</td>
                          <td className="py-2.5 font-mono">{m.warehouseId}</td>
                          <td className="py-2.5">
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold">
                              {m.category}
                            </span>
                          </td>
                          <td
                            className={`py-2.5 text-right font-mono font-bold ${
                              m.quantityDelta > 0
                                ? "text-emerald-700"
                                : m.quantityDelta < 0
                                  ? "text-red-700"
                                  : "text-slate-600"
                            }`}
                          >
                            {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                          </td>
                          <td className="py-2.5 text-right font-mono">
                            {m.previousAvailable} → <strong>{m.newAvailable}</strong>
                          </td>
                          <td className="py-2.5 text-slate-700">
                            {m.reason}{" "}
                            {m.relatedDocumentRef && (
                              <span className="font-mono font-semibold text-[#047857]">
                                [{m.relatedDocumentRef}]
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 font-mono text-[11px] text-slate-500">
                            {m.userResponsible}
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
                    className="rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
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
                      className="w-full rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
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
                          <span className="font-mono font-bold text-[#047857]">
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
                      <span className="font-mono text-xs font-bold text-[#047857]">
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
                  </div>
                ))}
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
                      className="w-full rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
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
                          <span className="font-mono font-bold text-[#047857]">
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
              7. CLIENTES Y CRM (COLOMBIA CC / NIT)
             ================================================================ */}
          {section === "customers" && (
            <div className="space-y-6">
              {/* Formulario CRUD para Crear o Actualizar Cliente */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Crear o Actualizar Ficha de Cliente en CRM (CRUD Auditado)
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
                            `Cliente ${c.firstName} ${c.lastName} guardado en CRM y registrado en Auditoría.`,
                          );
                        } catch (e) {
                          showToast("err", e instanceof Error ? e.message : "Error");
                        }
                      })
                    }
                    className="rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
                  >
                    + Guardar Cliente en CRM
                  </button>
                </div>
              </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Directorio de Clientes y Segmentación CRM
                  </h3>
                  <p className="text-xs text-slate-500">
                    Historial de compras, identificación de clientes recurrentes y cuentas B2B HORECA.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      "clientes-quavite.csv",
                      ["Nombre", "Correo", "Teléfono", "Documento", "Empresa", "Pedidos", "Total Gastado COP"],
                      data.customers.map((c) => [
                        `${c.firstName} ${c.lastName}`,
                        c.email,
                        c.phone,
                        `${c.documentType} ${c.documentNumber}`,
                        c.companyName ?? "",
                        c.totalOrders,
                        c.totalSpentCop,
                      ]),
                    )
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ↓ Exportar CRM CSV
                </button>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="pb-2.5">Cliente</th>
                      <th className="pb-2.5">Documento / NIT</th>
                      <th className="pb-2.5">Contacto</th>
                      <th className="pb-2.5">Ciudad Principal</th>
                      <th className="pb-2.5">Segmentos / Etiquetas</th>
                      <th className="pb-2.5 text-right">Pedidos</th>
                      <th className="pb-2.5 text-right">LTV (Total Comprado)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.customers.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 font-semibold text-slate-900">
                          {c.firstName} {c.lastName}
                          {c.companyName && (
                            <span className="block text-[11px] font-normal text-[#047857]">
                              {c.companyName}
                            </span>
                          )}
                        </td>
                        <td className="py-3 font-mono">
                          {c.documentType} {c.documentNumber}
                        </td>
                        <td className="py-3">
                          <div>{c.email}</div>
                          <div className="text-slate-500">{c.phone}</div>
                        </td>
                        <td className="py-3">
                          {c.addresses[0]?.city ?? "Bogotá D.C."} (
                          {c.addresses[0]?.department ?? "Cundinamarca"})
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap gap-1">
                            {c.tags.map((t) => (
                              <span
                                key={t}
                                className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 text-right font-mono font-bold">{c.totalOrders}</td>
                        <td className="py-3 text-right font-mono font-bold text-slate-900">
                          {cop(c.totalSpentCop)}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                try {
                                  await adminDeleteCustomerAction(c.id);
                                  await refreshSnapshot();
                                  showToast("ok", `Cliente ${c.email} eliminado y auditado.`);
                                } catch (e) {
                                  showToast("err", e instanceof Error ? e.message : "Error");
                                }
                              })
                            }
                            className="rounded border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                          >
                            🗑 Eliminar
                          </button>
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
                        className="w-full rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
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
                            <span className="font-mono text-sm font-bold text-[#047857]">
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
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900">
                Gestión de Devoluciones (RMA), Inspección Sanitaria y Reglas de Reintegro
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Regla estricta de calidad Quavite: los cartuchos abiertos o productos dañados jamás regresan al stock disponible para la venta; se envían a cuarentena/dañados.
              </p>

              <div className="mt-5 space-y-4">
                {data.returns.map((rma) => (
                  <div
                    key={rma.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <span className="font-mono text-sm font-bold text-[#047857]">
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
                              description: `Promoción activa en checkout Quavite Colombia`,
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
                      className="w-full rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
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
                      <span className="rounded bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-[#047857]">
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
              11. ANALÍTICA FINANCIERA Y OPERATIVA (CLASIFICACIÓN ABC)
             ================================================================ */}
          {section === "analytics" && (
            <div className="space-y-6">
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
                  <table className="w-full text-left text-xs">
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
                      className="rounded-lg border border-[#047857] bg-[#ECFDF5] px-3.5 py-2 text-xs font-bold text-[#047857] hover:bg-[#D1FAE5]"
                    >
                      ↻ Restaurar Reseñas Históricas Originales
                    </button>
                    <Link
                      href="/resenas"
                      target="_blank"
                      className="rounded-lg bg-[#047857] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#065f46]"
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
                  <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5] p-3">
                    <span className="text-[11px] font-semibold text-[#047857]">Publicadas en Tienda</span>
                    <p className="mt-1 font-mono text-lg font-bold text-[#047857]">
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
                    <span className="text-[11px] font-semibold text-slate-500">🌱 Línea Productos Ecológicos</span>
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
                    <div className="sm:col-span-4">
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
                      className="rounded-lg bg-[#047857] px-4 py-2 text-xs font-bold text-white hover:bg-[#065f46]"
                    >
                      + Importar y Publicar Reseña
                    </button>
                  </div>
                </div>

                {/* Tabla de Moderación de Reseñas */}
                <div className="mt-6">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Reseñas Registradas ({(data.reviews ?? []).length})
                  </h4>
                  {(data.reviews ?? []).length === 0 ? (
                    <div className="mt-3 rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                      No hay reseñas registradas aún. Las reseñas enviadas por clientes reales o importadas arriba aparecerán aquí para moderación.
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {(data.reviews ?? []).map((rev) => (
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
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-[#047857]">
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
                              {new Date(rev.createdAt).toLocaleString("es-CO")}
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
                                className="rounded bg-[#047857] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#065f46]"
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
                  <p className="mt-1 text-2xl font-bold text-[#047857]">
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

              {/* Gestión de Cuentas de Personal Autorizado y Roles (RBAC) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Gestión de Cuentas de Personal Autorizado, Roles (RBAC) y Activación
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Solo el <strong>SUPER_ADMIN</strong> puede crear cuentas de personal, asignar permisos por rol o activar/desactivar el acceso administrativo en el servidor.
                    </p>
                  </div>
                  <span className="rounded-full bg-[#ECFDF5] px-3 py-1 font-mono text-xs font-bold text-[#047857]">
                    {(data.staffAccounts ?? []).filter((s) => s.active).length} cuentas activas
                  </span>
                </div>

                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-bold text-slate-800">
                    + Crear o Actualizar Cuenta de Personal Autorizado
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
                        placeholder="operador@videcol.co"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Rol Asignado (RBAC) *
                      </label>
                      <select
                        value={staffRole}
                        onChange={(e) => setStaffRole(e.target.value as UserRole)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="ADMIN">ADMIN (Administrador General)</option>
                        <option value="SALES_MANAGER">SALES_MANAGER (Ventas y Pedidos)</option>
                        <option value="INVENTORY_MANAGER">INVENTORY_MANAGER (Inventario y Compras)</option>
                        <option value="WAREHOUSE_OPERATOR">WAREHOUSE_OPERATOR (Bodega y Despachos)</option>
                        <option value="SUPPORT">SUPPORT (Soporte y RMA)</option>
                        <option value="VIEWER">VIEWER (Solo Lectura / Auditor)</option>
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
                              assignedWarehouseId: staffWarehouseId || null,
                              password: staffPassword || undefined,
                              active: true,
                            });
                            await refreshSnapshot();
                            setStaffName("");
                            setStaffEmail("");
                            setStaffPassword("");
                            showToast("ok", "Cuenta de personal guardada y auditada.");
                          } catch (e) {
                            showToast("err", e instanceof Error ? e.message : "Error");
                          }
                        })
                      }
                      className="rounded-lg bg-[#047857] px-4 py-2 text-xs font-bold text-white hover:bg-[#065F46]"
                    >
                      + Guardar Cuenta de Personal
                    </button>
                  </div>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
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
                            <span className="rounded bg-[#ECFDF5] px-2 py-0.5 font-mono text-[10px] font-bold text-[#047857]">
                              {stf.role}
                            </span>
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
                                        `Cuenta ${stf.email} ${!stf.active ? "activada" : "desactivada"}.`,
                                      );
                                    } catch (e) {
                                      showToast("err", e instanceof Error ? e.message : "Error");
                                    }
                                  })
                                }
                                className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                                  stf.active
                                    ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
                                    : "border-[#047857] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]"
                                }`}
                              >
                                {stf.active ? "Desactivar Acceso" : "Reactivar Acceso"}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Gestión de Datos Operativos y Limpieza de Entorno
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Vacía todos los pedidos, clientes, envíos, devoluciones, traslados y órdenes de compra para dejar las tablas operativas en cero conservando el catálogo base de purificadores Quavite.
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
                <h3 className="text-sm font-bold text-slate-900">
                  Registro Inmutable de Auditoría de Seguridad y Operaciones (Audit Log)
                </h3>
                <ul className="mt-4 divide-y divide-slate-100 text-xs">
                  {data.auditLogs.map((log) => (
                    <li key={log.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                      <div>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold">
                          {log.action}
                        </span>
                        <span className="ml-2 text-slate-800">{log.summary}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {log.actorEmail} ({log.actorRole}) ·{" "}
                        {new Date(log.createdAt).toLocaleString("es-CO")}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
