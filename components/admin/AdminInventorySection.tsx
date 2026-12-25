"use client";

import { useMemo, useState } from "react";
import {
  BUSINESS_LINE_LABELS,
  type BusinessLine,
  type EnterpriseProduct,
  type InventoryLevel,
  type InventoryMovement,
  type MovementCategory,
  type Warehouse,
} from "@/lib/commerce/types";
import {
  computeInventoryRowAccounting,
  getWaterFilterFirstPriorityScore,
} from "@/lib/utils";
export { computeInventoryRowAccounting };

export type GuidedStockActionType =
  | "ENTRY"
  | "MANUAL_EXIT"
  | "ADJUSTMENT"
  | "RETURN";

export type InventoryStatusFilter = "ALL" | "AVAILABLE" | "LOW_STOCK" | "OUT_OF_STOCK";

export type InventorySortField =
  | "PRIORITY"
  | "AVAILABLE_ASC"
  | "AVAILABLE_DESC"
  | "NAME_ASC"
  | "SKU_ASC";

const MOVEMENT_CATEGORY_LABELS: Record<MovementCategory, string> = {
  INITIAL_STOCK: "Inventario inicial de apertura",
  PURCHASE_RECEIPT: "Entrada por compra a proveedor",
  SALE_RESERVATION: "Reserva por pedido de cliente",
  RESERVATION_RELEASE: "Liberación de reserva (pedido cancelado o expirado)",
  SALE_COMMIT: "Confirmación de venta pagada",
  FULFILLMENT_DEDUCTION: "Salida por despacho de pedido",
  MANUAL_ADJUSTMENT: "Movimiento manual de inventario",
  CYCLE_COUNT_RECONCILIATION: "Ajuste por conteo físico en bodega",
  TRANSFER_OUT: "Salida por traslado entre bodegas",
  TRANSFER_IN: "Entrada por traslado entre bodegas",
  DAMAGE_CLASSIFICATION: "Separación por producto averiado",
  QUALITY_CONTROL_HOLD: "Retención en revisión de calidad",
  QUALITY_CONTROL_RELEASE: "Liberación desde revisión de calidad",
  SAFETY_STOCK_ALLOCATION: "Reserva de stock de seguridad",
  RETURN_RESTOCK: "Devolución de cliente (reintegrada a la venta)",
  RETURN_DAMAGED: "Devolución de cliente (producto dañado/abierto, no disponible)",
};

function cop(amount: number): string {
  return `$${Math.round(amount).toLocaleString("es-CO")} COP`;
}

/**
 * Entrega 3.5: Authoritative inventory accounting breakdown per SKU and warehouse:
 *   noDisponibles = damaged + qualityControl + safetyStock (never double-counts reserved!)
 *   existencias   = disponibles + reservadas + comprometidas + noDisponibles (=== onHand)
 */
export function getInventoryStatusInfo(available: number, reorderPoint: number): {
  code: "AVAILABLE" | "LOW_STOCK" | "OUT_OF_STOCK";
  label: "Disponible" | "Stock bajo" | "Agotado";
  badgeClass: string;
  dotClass: string;
} {
  if (available <= 0) {
    return {
      code: "OUT_OF_STOCK",
      label: "Agotado",
      badgeClass: "border-red-200 bg-red-50 text-red-800",
      dotClass: "bg-red-600",
    };
  }
  if (available <= reorderPoint) {
    return {
      code: "LOW_STOCK",
      label: "Stock bajo",
      badgeClass: "border-amber-200 bg-amber-50 text-amber-900",
      dotClass: "bg-amber-500",
    };
  }
  return {
    code: "AVAILABLE",
    label: "Disponible",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
    dotClass: "bg-emerald-600",
  };
}

export function AdminInventorySection({
  products,
  warehouses,
  inventoryLevels,
  inventoryMovements,
  canWriteInventory,
  canWriteProducts = true,
  isPending,
  externalStatusFilter,
  onClearExternalFilter,
  externalModalTrigger,
  onClearExternalModalTrigger,
  onExecuteStockAction,
  onUpdateMinimumStock,
  onDownloadInventoryCsv,
  onCreateProductShortcut,
  onEditProductShortcut,
  onDeleteProductShortcut,
}: {
  products: EnterpriseProduct[];
  warehouses: Warehouse[];
  inventoryLevels: InventoryLevel[];
  inventoryMovements: InventoryMovement[];
  canWriteInventory: boolean;
  canWriteProducts?: boolean;
  isPending: boolean;
  externalStatusFilter?: InventoryStatusFilter | null;
  onClearExternalFilter?: () => void;
  externalModalTrigger?: {
    actionType: GuidedStockActionType;
    variantId?: string;
    warehouseId?: string;
  } | null;
  onClearExternalModalTrigger?: () => void;
  onExecuteStockAction: (input: {
    variantId: string;
    warehouseId: string;
    operation:
      | "ADD_AVAILABLE"
      | "SUBTRACT_AVAILABLE"
      | "SET_AVAILABLE"
      | "MARK_DAMAGED"
      | "CYCLE_COUNT"
      | "RETURN_RESTOCK"
      | "RETURN_DAMAGED";
    quantity: number;
    reason: string;
    relatedDocumentRef?: string | null;
  }) => Promise<boolean>;
  onUpdateMinimumStock: (input: {
    variantId: string;
    warehouseId: string;
    reorderPoint: number;
  }) => Promise<boolean>;
  onDownloadInventoryCsv: () => void;
  onCreateProductShortcut?: () => void;
  onEditProductShortcut?: (productId: string) => void;
  onDeleteProductShortcut?: (productId: string, productTitle: string) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [businessLineFilter, setBusinessLineFilter] = useState<"ALL" | BusinessLine>("ALL");
  const [warehouseFilter, setWarehouseFilter] = useState("ALL");
  const [localStatusFilter, setLocalStatusFilter] = useState<InventoryStatusFilter>("ALL");
  const [sortBy, setSortBy] = useState<InventorySortField>("PRIORITY");
  const [currentPage, setCurrentPage] = useState(1);
  const [showGlossary, setShowGlossary] = useState(true);
  const pageSize = 8;

  const statusFilter = externalStatusFilter ?? localStatusFilter;

  // Product Detail & Movement History Drawer state
  const [detailLevelId, setDetailLevelId] = useState<string | null>(null);
  const [editingMinStockLevelId, setEditingMinStockLevelId] = useState<string | null>(null);
  const [minStockInputValue, setMinStockInputValue] = useState<number>(15);

  // Guided Action Modal state
  const [activeActionModal, setActiveActionModal] = useState<{
    actionType: GuidedStockActionType;
    variantId: string;
    warehouseId: string;
  } | null>(null);

  const [modalQty, setModalQty] = useState<number>(10);
  const [modalReason, setModalReason] = useState<string>("");
  const [modalReference, setModalReference] = useState<string>("");
  const [adjustmentSubMode, setAdjustmentSubMode] = useState<
    "SET_AVAILABLE" | "CYCLE_COUNT" | "MARK_DAMAGED"
  >("SET_AVAILABLE");
  const [returnSubMode, setReturnSubMode] = useState<
    "RETURN_RESTOCK" | "RETURN_DAMAGED"
  >("RETURN_RESTOCK");
  const [modalError, setModalError] = useState<string | null>(null);

  // Open modal when triggered from Inicio or Productos shortcuts
  const effectiveModal = useMemo(() => {
    if (activeActionModal) return activeActionModal;
    if (externalModalTrigger) {
      const defaultLvl = inventoryLevels[0];
      return {
        actionType: externalModalTrigger.actionType,
        variantId: externalModalTrigger.variantId ?? defaultLvl?.variantId ?? "var-fil-001-ind",
        warehouseId: externalModalTrigger.warehouseId ?? defaultLvl?.warehouseId ?? "wh-bog-01",
      };
    }
    return null;
  }, [activeActionModal, externalModalTrigger, inventoryLevels]);

  const openGuidedModal = (
    actionType: GuidedStockActionType,
    variantId?: string,
    warehouseId?: string,
  ) => {
    const fallbackLevel =
      inventoryLevels.find(
        (l) =>
          (!variantId || l.variantId === variantId) &&
          (!warehouseId || l.warehouseId === warehouseId),
      ) ?? inventoryLevels[0];

    const vId = variantId ?? fallbackLevel?.variantId ?? "var-fil-001-ind";
    const wId = warehouseId ?? fallbackLevel?.warehouseId ?? "wh-bog-01";
    const currentLvl = inventoryLevels.find(
      (l) => l.variantId === vId && l.warehouseId === wId,
    );

    setModalError(null);
    setModalReference("");
    if (actionType === "ENTRY") {
      setModalQty(10);
      setModalReason("Recepción de mercancía de proveedor en bodega");
    } else if (actionType === "MANUAL_EXIT") {
      setModalQty(1);
      setModalReason("Salida manual por muestra comercial o consumo interno");
    } else if (actionType === "ADJUSTMENT") {
      setAdjustmentSubMode("SET_AVAILABLE");
      setModalQty(currentLvl?.available ?? 10);
      setModalReason("Ajuste tras conteo físico verificado en bodega");
    } else {
      setReturnSubMode("RETURN_RESTOCK");
      setModalQty(1);
      setModalReason("Devolución de cliente recibida e inspeccionada");
    }

    setActiveActionModal({
      actionType,
      variantId: vId,
      warehouseId: wId,
    });
  };

  const closeGuidedModal = () => {
    setActiveActionModal(null);
    setModalError(null);
    onClearExternalModalTrigger?.();
  };

  // Enrich inventory rows with product, variant, warehouse, and semantic status
  const enrichedRows = useMemo(() => {
    return inventoryLevels.map((lvl) => {
      const product = products.find((p) => p.id === lvl.productId);
      const variant = product?.variants.find((v) => v.id === lvl.variantId);
      const warehouse = warehouses.find((w) => w.id === lvl.warehouseId);
      const businessLine: BusinessLine = product?.businessLine ?? "WATER_FILTERS";
      const accounting = computeInventoryRowAccounting(lvl);
      const statusInfo = getInventoryStatusInfo(accounting.disponibles, lvl.reorderPoint);
      const imageUrl =
        variant?.imageUrl ||
        product?.images[0]?.url ||
        "/images/products/IMG_7046.webp";

      return {
        level: lvl,
        product,
        variant,
        warehouse,
        businessLine,
        productName: product?.title ?? lvl.sku,
        variantTitle: variant?.title ?? "Presentación estándar",
        reference: product?.reference ?? lvl.sku,
        category: product?.category ?? "General",
        imageUrl,
        existencias: accounting.existencias,
        reservadas: accounting.reservadas,
        comprometidas: accounting.comprometidas,
        disponibles: accounting.disponibles,
        noDisponibles: accounting.noDisponibles,
        stockMinimo: lvl.reorderPoint,
        statusInfo,
      };
    });
  }, [inventoryLevels, products, warehouses]);

  const categories = useMemo(() => {
    return Array.from(new Set(enrichedRows.map((r) => r.category).filter(Boolean)));
  }, [enrichedRows]);

  const filteredAndSortedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = enrichedRows.filter((row) => {
      if (businessLineFilter !== "ALL" && row.businessLine !== businessLineFilter) {
        return false;
      }
      if (categoryFilter !== "ALL" && row.category !== categoryFilter) {
        return false;
      }
      if (warehouseFilter !== "ALL" && row.level.warehouseId !== warehouseFilter) {
        return false;
      }
      if (statusFilter !== "ALL" && row.statusInfo.code !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return `${row.productName} ${row.variantTitle} ${row.level.sku} ${row.reference} ${row.category}`
        .toLowerCase()
        .includes(q);
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "PRIORITY") {
        const pA = getWaterFilterFirstPriorityScore({
          id: a.product?.id ?? a.level.productId,
          reference: a.reference,
          handle: a.product?.handle,
          title: a.productName,
          businessLine: a.businessLine,
          category: a.category,
        });
        const pB = getWaterFilterFirstPriorityScore({
          id: b.product?.id ?? b.level.productId,
          reference: b.reference,
          handle: b.product?.handle,
          title: b.productName,
          businessLine: b.businessLine,
          category: b.category,
        });
        if (pA !== pB) return pA - pB;
        return a.level.sku.localeCompare(b.level.sku, "es");
      }
      if (sortBy === "AVAILABLE_ASC") return a.disponibles - b.disponibles;
      if (sortBy === "AVAILABLE_DESC") return b.disponibles - a.disponibles;
      if (sortBy === "NAME_ASC") return a.productName.localeCompare(b.productName, "es");
      return a.level.sku.localeCompare(b.level.sku, "es");
    });
  }, [
    enrichedRows,
    businessLineFilter,
    categoryFilter,
    warehouseFilter,
    statusFilter,
    search,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = filteredAndSortedRows.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  // Compute summary totals
  const summaryStats = useMemo(() => {
    let totalExistencias = 0;
    let totalReservadas = 0;
    let totalDisponibles = 0;
    let lowStockItems = 0;
    let outOfStockItems = 0;
    for (const r of enrichedRows) {
      totalExistencias += r.existencias;
      totalReservadas += r.reservadas;
      totalDisponibles += r.disponibles;
      if (r.statusInfo.code === "LOW_STOCK") lowStockItems += 1;
      if (r.statusInfo.code === "OUT_OF_STOCK") outOfStockItems += 1;
    }
    return {
      totalExistencias,
      totalReservadas,
      totalDisponibles,
      lowStockItems,
      outOfStockItems,
    };
  }, [enrichedRows]);

  // Modal Before -> After calculation
  const modalPreview = useMemo(() => {
    if (!effectiveModal) return null;
    const row = enrichedRows.find(
      (r) =>
        r.level.variantId === effectiveModal.variantId &&
        r.level.warehouseId === effectiveModal.warehouseId,
    );
    if (!row) return null;

    const prevAvailable = row.disponibles;
    const prevOnHand = row.existencias;
    const prevDamaged = row.level.damaged;
    const qty = Number.isFinite(modalQty) ? Math.floor(modalQty) : 0;

    let nextAvailable = prevAvailable;
    let nextOnHand = prevOnHand;
    let nextDamaged = prevDamaged;
    let operation:
      | "ADD_AVAILABLE"
      | "SUBTRACT_AVAILABLE"
      | "SET_AVAILABLE"
      | "MARK_DAMAGED"
      | "CYCLE_COUNT"
      | "RETURN_RESTOCK"
      | "RETURN_DAMAGED" = "ADD_AVAILABLE";
    let validationError: string | null = null;

    if (effectiveModal.actionType === "ENTRY") {
      operation = "ADD_AVAILABLE";
      if (qty <= 0) {
        validationError = "Ingresa una cantidad mayor a 0 unidades para registrar la entrada.";
      } else {
        nextAvailable = prevAvailable + qty;
        nextOnHand = prevOnHand + qty;
      }
    } else if (effectiveModal.actionType === "MANUAL_EXIT") {
      operation = "SUBTRACT_AVAILABLE";
      if (qty <= 0) {
        validationError = "Ingresa una cantidad mayor a 0 unidades para registrar la salida.";
      } else if (qty > prevAvailable) {
        validationError = `No puedes retirar ${qty} unidades porque solo hay ${prevAvailable} disponibles para vender en esta bodega.`;
      } else {
        nextAvailable = prevAvailable - qty;
        nextOnHand = prevOnHand - qty;
      }
    } else if (effectiveModal.actionType === "ADJUSTMENT") {
      operation = adjustmentSubMode;
      if (adjustmentSubMode === "SET_AVAILABLE") {
        if (qty < 0) {
          validationError = "La cantidad disponible no puede ser negativa.";
        } else {
          const delta = qty - prevAvailable;
          nextAvailable = qty;
          nextOnHand = prevOnHand + delta;
        }
      } else if (adjustmentSubMode === "CYCLE_COUNT") {
        const minPhysicalRequired = row.reservadas + row.noDisponibles;
        if (qty < minPhysicalRequired) {
          validationError = `Las existencias físicas no pueden ser menores a ${minPhysicalRequired} uds (${row.reservadas} reservadas + ${row.noDisponibles} no disponibles).`;
        } else {
          const delta = qty - prevOnHand;
          nextOnHand = qty;
          nextAvailable = prevAvailable + delta;
        }
      } else {
        // MARK_DAMAGED
        if (qty <= 0) {
          validationError = "Ingresa cuántas unidades deseas separar como averiadas.";
        } else if (qty > prevAvailable) {
          validationError = `Solo hay ${prevAvailable} unidades disponibles para pasar a averiadas.`;
        } else {
          nextAvailable = prevAvailable - qty;
          nextDamaged = prevDamaged + qty;
          nextOnHand = prevOnHand;
        }
      }
    } else {
      // RETURN
      operation = returnSubMode;
      if (qty <= 0) {
        validationError = "Ingresa una cantidad devuelta mayor a 0 unidades.";
      } else if (returnSubMode === "RETURN_RESTOCK") {
        nextAvailable = prevAvailable + qty;
        nextOnHand = prevOnHand + qty;
      } else {
        nextAvailable = prevAvailable;
        nextDamaged = prevDamaged + qty;
        nextOnHand = prevOnHand + qty;
      }
    }

    const nextStatus = getInventoryStatusInfo(nextAvailable, row.stockMinimo);

    return {
      row,
      operation,
      prevAvailable,
      nextAvailable,
      prevOnHand,
      nextOnHand,
      prevDamaged,
      nextDamaged,
      nextStatus,
      validationError,
    };
  }, [
    effectiveModal,
    enrichedRows,
    modalQty,
    adjustmentSubMode,
    returnSubMode,
  ]);

  const detailRow = useMemo(() => {
    if (!detailLevelId) return null;
    return enrichedRows.find((r) => r.level.id === detailLevelId) ?? null;
  }, [detailLevelId, enrichedRows]);

  const detailMovements = useMemo(() => {
    if (!detailRow) return [];
    return inventoryMovements.filter(
      (m) =>
        m.variantId === detailRow.level.variantId || m.sku === detailRow.level.sku,
    );
  }, [detailRow, inventoryMovements]);

  return (
    <div className="space-y-6">
      {/* Encabezado de Inventario + Acciones Principales Claras */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF8F0] px-3 py-1 text-xs font-bold text-[#192B46]">
              📦 Control de Inventario en Tiempo Real
            </span>
            <h3 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
              ¿Cuántas unidades tengo y cuántas puedo vender hoy?
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
              Consulta tus existencias reales, identifica qué productos se están agotando y registra entradas, salidas, ajustes o devoluciones con vista previa antes de guardar.
            </p>
          </div>

          {(canWriteInventory || canWriteProducts) && (
            <div className="flex flex-wrap items-center gap-2">
              {canWriteProducts && onCreateProductShortcut && (
                <button
                  type="button"
                  onClick={onCreateProductShortcut}
                  className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-slate-800"
                >
                  + Crear nuevo producto
                </button>
              )}
              {canWriteInventory && (
                <>
                  <button
                    type="button"
                    onClick={() => openGuidedModal("ENTRY")}
                    className="rounded-xl bg-[#192B46] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#111E33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#192B46]"
                  >
                    + Registrar entrada
                  </button>
                  <button
                    type="button"
                    onClick={() => openGuidedModal("MANUAL_EXIT")}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    − Registrar salida manual
                  </button>
                  <button
                    type="button"
                    onClick={() => openGuidedModal("ADJUSTMENT")}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    ⇄ Ajustar inventario
                  </button>
                  <button
                    type="button"
                    onClick={() => openGuidedModal("RETURN")}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    ↩ Registrar devolución
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Resumen Rápido de Unidades */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-emerald-200 bg-[#FFF8F0]/70 p-3.5">
            <span className="text-xs font-semibold text-[#192B46]">
              Disponibles para vender
            </span>
            <p className="mt-1 font-mono text-2xl font-bold text-[#192B46]">
              {summaryStats.totalDisponibles} uds
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-900">
              Unidades que los clientes pueden comprar ahora en la tienda
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <span className="text-xs font-semibold text-slate-600">
              Existencias físicas totales
            </span>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              {summaryStats.totalExistencias} uds
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Suma de disponibles + reservadas + no disponibles
            </p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
            <span className="text-xs font-semibold text-blue-900">
              Reservadas en pedidos
            </span>
            <p className="mt-1 font-mono text-2xl font-bold text-blue-900">
              {summaryStats.totalReservadas} uds
            </p>
            <p className="mt-0.5 text-[11px] text-blue-800">
              Apartadas para pedidos activos pendientes de envío
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onClearExternalFilter?.();
              setLocalStatusFilter(
                statusFilter === "LOW_STOCK" ? "ALL" : "LOW_STOCK",
              );
              setCurrentPage(1);
            }}
            className={`rounded-xl border p-3.5 text-left transition-colors ${
              statusFilter === "LOW_STOCK"
                ? "border-amber-500 bg-amber-100/80 ring-2 ring-amber-500/30"
                : "border-amber-200 bg-amber-50/60 hover:bg-amber-100/50"
            }`}
          >
            <span className="text-xs font-semibold text-amber-900">
              Con stock bajo (Alerta)
            </span>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-900">
              {summaryStats.lowStockItems}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-amber-800 underline">
              {statusFilter === "LOW_STOCK" ? "Ver todos" : "Filtrar stock bajo →"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              onClearExternalFilter?.();
              setLocalStatusFilter(
                statusFilter === "OUT_OF_STOCK" ? "ALL" : "OUT_OF_STOCK",
              );
              setCurrentPage(1);
            }}
            className={`rounded-xl border p-3.5 text-left transition-colors ${
              statusFilter === "OUT_OF_STOCK"
                ? "border-red-500 bg-red-100/80 ring-2 ring-red-500/30"
                : "border-red-200 bg-red-50/60 hover:bg-red-100/50"
            }`}
          >
            <span className="text-xs font-semibold text-red-900">
              Productos agotados
            </span>
            <p className="mt-1 font-mono text-2xl font-bold text-red-800">
              {summaryStats.outOfStockItems}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-red-800 underline">
              {statusFilter === "OUT_OF_STOCK" ? "Ver todos" : "Filtrar agotados →"}
            </p>
          </button>
        </div>

        {/* Guía Clara de Términos de Inventario (Español Sencillo) */}
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/90 p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-800">
              💡 ¿Cómo funciona cada cantidad en tu inventario?
            </p>
            <button
              type="button"
              onClick={() => setShowGlossary((v) => !v)}
              className="text-xs font-semibold text-[#192B46] hover:underline"
            >
              {showGlossary ? "Ocultar explicación" : "Ver explicación"}
            </button>
          </div>

          {showGlossary && (
            <div className="mt-3 grid gap-3 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                <strong className="text-slate-900">1. Existencias:</strong> Es el total físico que hay en la bodega. Siempre cumple la regla:{" "}
                <span className="font-semibold text-slate-800">
                  Existencias = Disponibles para vender + Reservadas + No disponibles
                </span>
                .
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                <strong className="text-blue-900">2. Reservadas:</strong> Unidades apartadas cuando un cliente hace un pedido. Si el pedido se despacha, se descuentan de Existencias; si se cancela o expira, vuelven a{" "}
                <span className="font-semibold text-[#192B46]">Disponibles para vender</span>.
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                <strong className="text-[#192B46]">3. Disponibles para vender:</strong> Son las unidades libres que tu tienda pública ofrece a los compradores. El checkout impide compras por encima de este número.
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                <strong className="text-amber-900">4. Devoluciones y Stock mínimo:</strong> Un reembolso de dinero no suma stock automáticamente. Solo cuando registras una devolución física sellada vuelve a estar disponible; si llega abierta o dañada, pasa a cuarentena/no disponible.
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Barra de Búsqueda, Filtros por Categoría y Estado, Ordenamiento y Exportación */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
          <div className="sm:col-span-2">
            <label
              htmlFor="inv-search-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Buscar por nombre, SKU o referencia
            </label>
            <input
              id="inv-search-input"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Ej. Galletas de Hígado, SNK-001, Alimento Seco, Pouch..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 focus:border-[#B94417] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="inv-category-filter"
              className="block text-xs font-semibold text-slate-700"
            >
              Categoría
            </label>
            <select
              id="inv-category-filter"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#192B46] focus:outline-none"
            >
              <option value="ALL">Todas las categorías</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="inv-status-filter"
              className="block text-xs font-semibold text-slate-700"
            >
              Estado de inventario
            </label>
            <select
              id="inv-status-filter"
              value={statusFilter}
              onChange={(e) => {
                onClearExternalFilter?.();
                setLocalStatusFilter(e.target.value as InventoryStatusFilter);
                setCurrentPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#192B46] focus:outline-none"
            >
              <option value="ALL">Todos los estados</option>
              <option value="AVAILABLE">Disponible</option>
              <option value="LOW_STOCK">Stock bajo</option>
              <option value="OUT_OF_STOCK">Agotado</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="inv-warehouse-filter"
              className="block text-xs font-semibold text-slate-700"
            >
              Bodega
            </label>
            <select
              id="inv-warehouse-filter"
              value={warehouseFilter}
              onChange={(e) => {
                setWarehouseFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#192B46] focus:outline-none"
            >
              <option value="ALL">Todas las bodegas</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.city} ({w.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="inv-sort-by"
              className="block text-xs font-semibold text-slate-700"
            >
              Ordenar por
            </label>
            <select
              id="inv-sort-by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as InventorySortField)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#192B46] focus:outline-none"
            >
              <option value="PRIORITY">🐾 Prioridad: Alimento canino primero</option>
              <option value="AVAILABLE_ASC">Menor disponibilidad primero</option>
              <option value="AVAILABLE_DESC">Mayor disponibilidad primero</option>
              <option value="NAME_ASC">Nombre de producto (A - Z)</option>
              <option value="SKU_ASC">SKU / Referencia (A - Z)</option>
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "Todas las líneas" },
                { id: "WATER_FILTERS", label: "🐾 Alimento Seco y Nutrición" },
                { id: "ECOLOGICAL_PRODUCTS", label: "🐾 Snacks y Galletas" },
              ] as const
            ).map((lineTab) => (
              <button
                key={lineTab.id}
                type="button"
                onClick={() => {
                  setBusinessLineFilter(lineTab.id);
                  setCurrentPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  businessLineFilter === lineTab.id
                    ? "bg-[#192B46] text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {lineTab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {(search ||
              categoryFilter !== "ALL" ||
              statusFilter !== "ALL" ||
              warehouseFilter !== "ALL" ||
              businessLineFilter !== "ALL") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setCategoryFilter("ALL");
                  setWarehouseFilter("ALL");
                  setBusinessLineFilter("ALL");
                  setLocalStatusFilter("ALL");
                  onClearExternalFilter?.();
                  setCurrentPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                ✕ Limpiar filtros
              </button>
            )}
            <button
              type="button"
              onClick={onDownloadInventoryCsv}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              ↓ Descargar inventario (CSV)
            </button>
          </div>
        </div>

        {/* Estado Vacío Claro cuando ningún producto coincide */}
        {filteredAndSortedRows.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <p className="text-sm font-bold text-slate-900">
              No encontramos productos que coincidan con tu búsqueda o filtros
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Prueba buscando con otro nombre, SKU o referencia, o restablece los filtros activos.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setCategoryFilter("ALL");
                setWarehouseFilter("ALL");
                setBusinessLineFilter("ALL");
                setLocalStatusFilter("ALL");
                onClearExternalFilter?.();
                setCurrentPage(1);
              }}
              className="mt-4 rounded-xl bg-[#192B46] px-4 py-2 text-xs font-bold text-white hover:bg-[#111E33]"
            >
              Ver todo el inventario
            </button>
          </div>
        ) : (
          <>
            {/* Vista de Escritorio (Tabla Clara con Explicaciones en Encabezados) */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="pb-3 font-bold">Producto</th>
                    <th className="pb-3 font-bold">SKU / Referencia</th>
                    <th className="pb-3 font-bold">Categoría y Bodega</th>
                    <th className="pb-3 text-right font-bold" title="Total físico en bodega">
                      Existencias
                      <span className="block text-[10px] font-normal text-slate-400">
                        Total en bodega
                      </span>
                    </th>
                    <th
                      className="pb-3 text-right font-bold"
                      title="Checkout confirmado con pago aún pendiente (30 min)"
                    >
                      Reservadas
                      <span className="block text-[10px] font-normal text-slate-400">
                        Pago pendiente
                      </span>
                    </th>
                    <th
                      className="pb-3 text-right font-bold"
                      title="Pago confirmado pendientes de despacho físico"
                    >
                      Comprometidas
                      <span className="block text-[10px] font-normal text-slate-400">
                        Pagadas por despachar
                      </span>
                    </th>
                    <th
                      className="pb-3 text-right font-bold text-[#192B46]"
                      title="Unidades libres para vender en la tienda"
                    >
                      Disponibles para vender
                      <span className="block text-[10px] font-normal text-emerald-700">
                        Para la tienda hoy
                      </span>
                    </th>
                    <th
                      className="pb-3 text-right font-bold"
                      title="Alerta cuando las disponibles llegan o bajan de este número"
                    >
                      Stock mínimo
                      <span className="block text-[10px] font-normal text-slate-400">
                        Alerta reposición
                      </span>
                    </th>
                    <th className="pb-3 text-center font-bold">Estado</th>
                    <th className="pb-3 text-right font-bold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedRows.map((row) => (
                    <tr
                      key={row.level.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="py-3.5 pr-3">
                        <div className="flex items-center gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={row.imageUrl}
                            alt={row.productName}
                            className="size-11 shrink-0 rounded-xl border border-slate-200 bg-slate-50 object-contain p-1"
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setDetailLevelId(row.level.id)}
                              className="text-left font-bold text-slate-900 hover:text-[#192B46] hover:underline"
                            >
                              {row.productName}
                            </button>
                            <span className="block text-[11px] text-slate-500">
                              {row.variantTitle}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 pr-3">
                        <span className="font-mono font-bold text-slate-900">
                          {row.level.sku}
                        </span>
                        <span className="block font-mono text-[11px] text-slate-500">
                          Ref: {row.reference}
                        </span>
                      </td>

                      <td className="py-3.5 pr-3">
                        <span className="font-medium text-slate-800">{row.category}</span>
                        <span className="block text-[11px] text-slate-500">
                          Bodega: {row.warehouse?.city ?? row.level.warehouseId} (
                          {row.warehouse?.code ?? row.level.warehouseId})
                        </span>
                      </td>

                      <td className="py-3.5 text-right font-mono text-sm font-bold text-slate-900">
                        {row.existencias}
                        {row.noDisponibles > 0 && (
                          <span className="block text-[10px] font-normal text-red-700">
                            ({row.noDisponibles} no disp.)
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 text-right font-mono text-sm font-semibold text-amber-800">
                        {row.reservadas}
                      </td>

                      <td className="py-3.5 text-right font-mono text-sm font-semibold text-blue-800">
                        {row.comprometidas}
                      </td>

                      <td className="py-3.5 text-right">
                        <span className="inline-block rounded-lg bg-[#FFF8F0] px-2.5 py-1 font-mono text-sm font-bold text-[#192B46]">
                          {row.disponibles} uds
                        </span>
                      </td>

                      <td className="py-3.5 text-right font-mono text-xs text-slate-700">
                        {editingMinStockLevelId === row.level.id ? (
                          <div className="inline-flex items-center justify-end gap-1">
                            <input
                              type="number"
                              min={0}
                              value={minStockInputValue}
                              onChange={(e) => setMinStockInputValue(Number(e.target.value))}
                              aria-label="Nuevo stock mínimo"
                              className="w-16 rounded border border-slate-300 px-1.5 py-1 text-right font-mono text-xs"
                            />
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={async () => {
                                await onUpdateMinimumStock({
                                  variantId: row.level.variantId,
                                  warehouseId: row.level.warehouseId,
                                  reorderPoint: Math.max(0, minStockInputValue),
                                });
                                setEditingMinStockLevelId(null);
                              }}
                              className="rounded bg-[#192B46] px-2 py-1 text-[10px] font-bold text-white"
                            >
                              Guardar
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <span>{row.stockMinimo} uds</span>
                            {canWriteInventory && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMinStockLevelId(row.level.id);
                                  setMinStockInputValue(row.stockMinimo);
                                }}
                                title="Cambiar stock mínimo de alerta"
                                className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50"
                              >
                                Cambiar
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${row.statusInfo.badgeClass}`}
                        >
                          <span className={`size-1.5 rounded-full ${row.statusInfo.dotClass}`} />
                          {row.statusInfo.label}
                        </span>
                      </td>

                      <td className="py-3.5 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {canWriteInventory && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  openGuidedModal(
                                    "ENTRY",
                                    row.level.variantId,
                                    row.level.warehouseId,
                                  )
                                }
                                className="rounded-lg bg-[#192B46] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#111E33]"
                              >
                                + Registrar entrada
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openGuidedModal(
                                    "MANUAL_EXIT",
                                    row.level.variantId,
                                    row.level.warehouseId,
                                  )
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                − Salida
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openGuidedModal(
                                    "ADJUSTMENT",
                                    row.level.variantId,
                                    row.level.warehouseId,
                                  )
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                ⇄ Ajustar
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openGuidedModal(
                                    "RETURN",
                                    row.level.variantId,
                                    row.level.warehouseId,
                                  )
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                ↩ Devolución
                              </button>
                            </>
                          )}
                          {canWriteProducts && onEditProductShortcut && (
                            <button
                              type="button"
                              onClick={() => onEditProductShortcut(row.level.productId)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                            >
                              ✎ Editar
                            </button>
                          )}
                          {canWriteProducts && onDeleteProductShortcut && (
                            <button
                              type="button"
                              onClick={() =>
                                void onDeleteProductShortcut(
                                  row.level.productId || row.level.id,
                                  row.productName,
                                )
                              }
                              className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
                            >
                              🗑 Eliminar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDetailLevelId(row.level.id)}
                            className="rounded-lg border border-emerald-700/30 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
                          >
                            Historial
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Vista Móvil (< 768px): Tarjetas Legibles con Cantidades y Acciones al Alcance */}
            <div className="mt-4 space-y-3 md:hidden">
              {paginatedRows.map((row) => (
                <div
                  key={row.level.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={row.imageUrl}
                        alt={row.productName}
                        className="size-12 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1"
                      />
                      <div>
                        <button
                          type="button"
                          onClick={() => setDetailLevelId(row.level.id)}
                          className="text-left text-xs font-bold text-slate-900 hover:text-[#192B46]"
                        >
                          {row.productName}
                        </button>
                        <p className="text-[11px] text-slate-500">{row.variantTitle}</p>
                        <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          SKU: {row.level.sku} · {row.category} ·{" "}
                          {row.warehouse?.city ?? row.level.warehouseId}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold ${row.statusInfo.badgeClass}`}
                    >
                      {row.statusInfo.label}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-4 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-center text-xs">
                    <div>
                      <span className="block text-[10px] text-slate-500">Existencias</span>
                      <strong className="font-mono text-sm text-slate-900">
                        {row.existencias}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-500">Reservadas</span>
                      <strong className="font-mono text-sm text-blue-800">
                        {row.reservadas}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-[#FFF8F0] py-0.5">
                      <span className="block text-[10px] font-semibold text-[#192B46]">
                        Disponibles
                      </span>
                      <strong className="font-mono text-sm font-bold text-[#192B46]">
                        {row.disponibles}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-500">Stock mín.</span>
                      <strong className="font-mono text-sm text-slate-700">
                        {row.stockMinimo}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {canWriteInventory && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            openGuidedModal(
                              "ENTRY",
                              row.level.variantId,
                              row.level.warehouseId,
                            )
                          }
                          className="flex-1 rounded-xl bg-[#192B46] px-3 py-2 text-center text-xs font-bold text-white"
                        >
                          + Registrar entrada
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openGuidedModal(
                              "MANUAL_EXIT",
                              row.level.variantId,
                              row.level.warehouseId,
                            )
                          }
                          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
                        >
                          − Salida
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openGuidedModal(
                              "ADJUSTMENT",
                              row.level.variantId,
                              row.level.warehouseId,
                            )
                          }
                          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
                        >
                          ⇄ Ajustar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openGuidedModal(
                              "RETURN",
                              row.level.variantId,
                              row.level.warehouseId,
                            )
                          }
                          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
                        >
                          ↩ Devolución
                        </button>
                      </>
                    )}
                    {canWriteProducts && onEditProductShortcut && (
                      <button
                        type="button"
                        onClick={() => onEditProductShortcut(row.level.productId)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        ✎ Editar producto
                      </button>
                    )}
                    {canWriteProducts && onDeleteProductShortcut && (
                      <button
                        type="button"
                        onClick={() =>
                          void onDeleteProductShortcut(
                            row.level.productId || row.level.id,
                            row.productName,
                          )
                        }
                        className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700"
                      >
                        🗑 Eliminar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailLevelId(row.level.id)}
                      className="rounded-xl border border-emerald-700/30 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900"
                    >
                      Ver historial
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Paginación */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-600">
              <span>
                Mostrando{" "}
                <strong>
                  {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredAndSortedRows.length)}
                </strong>{" "}
                de <strong>{filteredAndSortedRows.length}</strong> registros de inventario
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  ← Anterior
                </button>
                <span className="font-mono font-semibold">
                  Página {safePage} de {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Siguiente →
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Historial General de Movimientos de Inventario ("¿Qué cambió en el inventario y por qué?") */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Historial de movimientos de inventario (¿Qué cambió y por qué?)
            </h3>
            <p className="text-xs text-slate-500">
              Cada entrada, salida, venta, reserva o devolución queda registrada con fecha, hora, motivo, responsable y pedido relacionado.
            </p>
          </div>
        </div>

        {inventoryMovements.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Aún no se han registrado movimientos manuales ni ventas en este período. Cuando registres una entrada, un ajuste o se confirme un pedido, verás aquí cada cambio explicado paso a paso.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2.5 font-bold">Fecha y hora</th>
                  <th className="pb-2.5 font-bold">Producto / SKU</th>
                  <th className="pb-2.5 font-bold">Tipo de movimiento</th>
                  <th className="pb-2.5 text-right font-bold">Cambio</th>
                  <th className="pb-2.5 text-right font-bold">Disponibles (Antes → Ahora)</th>
                  <th className="pb-2.5 font-bold">Motivo y pedido / referencia</th>
                  <th className="pb-2.5 font-bold">Registrado por</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inventoryMovements.slice(0, 25).map((m) => {
                  const prod = products.find((p) => p.id === m.productId);
                  return (
                    <tr key={m.id}>
                      <td className="py-2.5 font-mono text-[11px] text-slate-500">
                        {new Date(m.timestamp).toLocaleString("es-CO", { timeZone: "UTC" })}
                      </td>
                      <td className="py-2.5">
                        <strong className="text-slate-900">
                          {m.productTitle ?? prod?.title ?? m.sku}
                        </strong>
                        <span className="block font-mono text-[11px] text-[#192B46]">
                          SKU: {m.sku} · Bodega: {m.warehouseId}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-800">
                          {MOVEMENT_CATEGORY_LABELS[m.category] ?? m.category}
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
                        {m.quantityDelta > 0
                          ? `+${m.quantityDelta} uds`
                          : `${m.quantityDelta} uds`}
                      </td>
                      <td className="py-2.5 text-right font-mono">
                        {m.previousAvailable} uds →{" "}
                        <strong className="text-slate-900">{m.newAvailable} uds</strong>
                      </td>
                      <td className="py-2.5 text-slate-700">
                        {m.reason}
                        {m.relatedDocumentRef && (
                          <span className="ml-1.5 rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#192B46]">
                            Ref: {m.relatedDocumentRef}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-slate-500">
                        {m.userResponsible}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* =====================================================================
          MODAL GUIADO PARA LAS 4 ACCIONES DE INVENTARIO CON VISTA PREVIA ANTES → DESPUÉS
         ===================================================================== */}
      {effectiveModal && modalPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guided-stock-modal-title"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <span className="rounded-full bg-[#FFF8F0] px-3 py-1 text-[11px] font-bold text-[#192B46]">
                  {effectiveModal.actionType === "ENTRY"
                    ? "1 · Registrar entrada de mercancía"
                    : effectiveModal.actionType === "MANUAL_EXIT"
                      ? "2 · Registrar salida manual"
                      : effectiveModal.actionType === "ADJUSTMENT"
                        ? "3 · Ajustar inventario por conteo o avería"
                        : "4 · Registrar devolución de cliente"}
                </span>
                <h4
                  id="guided-stock-modal-title"
                  className="mt-2 text-base font-bold text-slate-900 sm:text-lg"
                >
                  {effectiveModal.actionType === "ENTRY"
                    ? "Registrar entrada de unidades"
                    : effectiveModal.actionType === "MANUAL_EXIT"
                      ? "Registrar salida manual de unidades"
                      : effectiveModal.actionType === "ADJUSTMENT"
                        ? "Ajustar cantidades de inventario"
                        : "Registrar devolución física de producto"}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {effectiveModal.actionType === "ENTRY"
                    ? "Suma unidades nuevas recibidas de tu proveedor o planta directamente a las unidades disponibles para vender."
                    : effectiveModal.actionType === "MANUAL_EXIT"
                      ? "Descuenta unidades por muestras comerciales, consumo interno o salidas fuera de pedidos online."
                      : effectiveModal.actionType === "ADJUSTMENT"
                        ? "Corrige las unidades tras un conteo físico en estantería o separa unidades que sufrieron averías."
                        : "Registra el reingreso físico de un producto devuelto e indica si está sellado para volver a venderse o si llegó dañado."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeGuidedModal}
                aria-label="Cerrar ventana"
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Selector de Producto y Bodega */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Producto y presentación
                  </label>
                  <select
                    value={effectiveModal.variantId}
                    onChange={(e) => {
                      const nextVarId = e.target.value;
                      const matchLvl =
                        inventoryLevels.find(
                          (l) =>
                            l.variantId === nextVarId &&
                            l.warehouseId === effectiveModal.warehouseId,
                        ) ?? inventoryLevels.find((l) => l.variantId === nextVarId);
                      setActiveActionModal({
                        actionType: effectiveModal.actionType,
                        variantId: nextVarId,
                        warehouseId:
                          matchLvl?.warehouseId ?? effectiveModal.warehouseId,
                      });
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {products.flatMap((p) =>
                      p.variants
                        .filter(
                          (v) =>
                            !p.bundleComponents.some((b) => b.bundleVariantId === v.id),
                        )
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            [{v.sku}] {p.title} — {v.title}
                          </option>
                        )),
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Bodega
                  </label>
                  <select
                    value={effectiveModal.warehouseId}
                    onChange={(e) =>
                      setActiveActionModal({
                        ...effectiveModal,
                        warehouseId: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.city} ({w.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Opciones específicas para Ajuste o Devolución */}
              {effectiveModal.actionType === "ADJUSTMENT" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    ¿Qué tipo de ajuste deseas hacer?
                  </label>
                  <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                    {[
                      {
                        id: "SET_AVAILABLE" as const,
                        title: "Fijar disponibles",
                        desc: "Escribe cuántas unidades disponibles para vender hay realmente.",
                      },
                      {
                        id: "CYCLE_COUNT" as const,
                        title: "Conteo de existencias",
                        desc: "Escribe el total físico contado en la estantería.",
                      },
                      {
                        id: "MARK_DAMAGED" as const,
                        title: "Separar averiadas",
                        desc: "Pasa unidades disponibles a no disponibles por daño.",
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAdjustmentSubMode(opt.id);
                          if (opt.id === "SET_AVAILABLE") {
                            setModalQty(modalPreview.prevAvailable);
                          } else if (opt.id === "CYCLE_COUNT") {
                            setModalQty(modalPreview.prevOnHand);
                          } else {
                            setModalQty(1);
                          }
                        }}
                        className={`rounded-xl border p-2.5 text-left text-xs transition-colors ${
                          adjustmentSubMode === opt.id
                            ? "border-[#192B46] bg-[#FFF8F0] text-slate-900"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        <strong className="block text-slate-900">{opt.title}</strong>
                        <span className="mt-0.5 block text-[11px]">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {effectiveModal.actionType === "RETURN" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Estado físico del producto devuelto
                  </label>
                  <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setReturnSubMode("RETURN_RESTOCK")}
                      className={`rounded-xl border p-3 text-left text-xs ${
                        returnSubMode === "RETURN_RESTOCK"
                          ? "border-[#192B46] bg-[#FFF8F0] text-slate-900"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      <strong className="block text-[#192B46]">
                        ✓ En buen estado / Sellado
                      </strong>
                      <span className="mt-0.5 block text-[11px]">
                        Se suma nuevamente a las unidades disponibles para vender.
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnSubMode("RETURN_DAMAGED")}
                      className={`rounded-xl border p-3 text-left text-xs ${
                        returnSubMode === "RETURN_DAMAGED"
                          ? "border-amber-600 bg-amber-50 text-slate-900"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      <strong className="block text-amber-900">
                        ⚠ Abierto o con daño
                      </strong>
                      <span className="mt-0.5 block text-[11px]">
                        Por higiene y calidad no vuelve a la venta; pasa a unidades no disponibles.
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Cantidad y Referencia */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="modal-stock-qty"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {effectiveModal.actionType === "ADJUSTMENT" &&
                    adjustmentSubMode === "SET_AVAILABLE"
                      ? "Nueva cantidad disponible exacta *"
                      : effectiveModal.actionType === "ADJUSTMENT" &&
                          adjustmentSubMode === "CYCLE_COUNT"
                        ? "Nuevas existencias físicas contadas *"
                        : "Cantidad de unidades *"}
                  </label>
                  <input
                    id="modal-stock-qty"
                    type="number"
                    min={0}
                    value={modalQty}
                    onChange={(e) => setModalQty(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm font-bold text-slate-900 focus:border-[#192B46] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="modal-stock-ref"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Pedido, factura u orden relacionada (Opcional)
                  </label>
                  <input
                    id="modal-stock-ref"
                    type="text"
                    value={modalReference}
                    onChange={(e) => setModalReference(e.target.value)}
                    placeholder="Ej. FAC-1042, ORD-2026-000001, PO-2026..."
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs text-slate-900 focus:border-[#192B46] focus:outline-none"
                  />
                </div>
              </div>

              {/* Motivo del Movimiento */}
              <div>
                <label
                  htmlFor="modal-stock-reason"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Motivo del movimiento (quedará registrado en el historial) *
                </label>
                <input
                  id="modal-stock-reason"
                  type="text"
                  value={modalReason}
                  onChange={(e) => setModalReason(e.target.value)}
                  placeholder="Explica brevemente por qué realizas este movimiento..."
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-[#192B46] focus:outline-none"
                />
              </div>

              {/* VISTA PREVIA OBLIGATORIA: CANTIDAD ANTERIOR → CANTIDAD RESULTANTE */}
              <div className="rounded-2xl border border-emerald-700/30 bg-[#FFF8F0]/60 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#192B46]">
                  Vista previa antes de guardar (Anterior → Resultante)
                </p>
                <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-emerald-200 bg-white p-3">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Disponibles para vender
                    </span>
                    <div className="mt-1 flex items-baseline gap-2 font-mono">
                      <span className="text-xs text-slate-400 line-through">
                        {modalPreview.prevAvailable} uds
                      </span>
                      <span className="text-base font-bold text-[#192B46]">
                        → {modalPreview.nextAvailable} uds
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Existencias en bodega
                    </span>
                    <div className="mt-1 flex items-baseline gap-2 font-mono">
                      <span className="text-xs text-slate-400 line-through">
                        {modalPreview.prevOnHand} uds
                      </span>
                      <span className="text-base font-bold text-slate-900">
                        → {modalPreview.nextOnHand} uds
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Estado resultante
                    </span>
                    <div className="mt-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${modalPreview.nextStatus.badgeClass}`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${modalPreview.nextStatus.dotClass}`}
                        />
                        {modalPreview.nextStatus.label}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {(modalPreview.validationError || modalError) && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-800"
                >
                  {modalPreview.validationError ?? modalError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={closeGuidedModal}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    isPending ||
                    Boolean(modalPreview.validationError) ||
                    modalReason.trim().length < 3
                  }
                  onClick={async () => {
                    setModalError(null);
                    const ok = await onExecuteStockAction({
                      variantId: effectiveModal.variantId,
                      warehouseId: effectiveModal.warehouseId,
                      operation: modalPreview.operation,
                      quantity: Math.floor(modalQty),
                      reason: modalReason.trim(),
                      relatedDocumentRef: modalReference.trim() || null,
                    });
                    if (ok) {
                      closeGuidedModal();
                    }
                  }}
                  className="rounded-xl bg-[#192B46] px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#111E33] disabled:opacity-50"
                >
                  {isPending ? "Guardando movimiento..." : "✓ Confirmar y guardar en inventario"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          VISTA DE DETALLE DEL PRODUCTO E HISTORIAL DE MOVIMIENTOS
         ===================================================================== */}
      {detailRow && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-inv-detail-title"
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={detailRow.imageUrl}
                  alt={detailRow.productName}
                  className="size-14 rounded-xl border border-slate-200 bg-slate-50 object-contain p-1.5"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                      {detailRow.level.sku}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${detailRow.statusInfo.badgeClass}`}
                    >
                      {detailRow.statusInfo.label}
                    </span>
                  </div>
                  <h4
                    id="product-inv-detail-title"
                    className="mt-1 text-base font-bold text-slate-900"
                  >
                    {detailRow.productName}
                  </h4>
                  <p className="text-xs text-slate-500">
                    Presentación: {detailRow.variantTitle} · Categoría: {detailRow.category} · Bodega:{" "}
                    {detailRow.warehouse?.name ?? detailRow.level.warehouseId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailLevelId(null)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100"
              >
                ✕ Cerrar
              </button>
            </div>

            {/* Desglose de Cantidades del Producto */}
            <div className="mt-4 grid gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-emerald-200 bg-[#FFF8F0] p-3">
                <span className="text-[11px] font-semibold text-[#192B46]">
                  Disponibles para vender
                </span>
                <p className="mt-1 font-mono text-xl font-bold text-[#192B46]">
                  {detailRow.disponibles} uds
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-[11px] font-semibold text-slate-600">
                  Existencias físicas
                </span>
                <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                  {detailRow.existencias} uds
                </p>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
                <span className="text-[11px] font-semibold text-blue-900">
                  Reservadas en pedidos
                </span>
                <p className="mt-1 font-mono text-xl font-bold text-blue-900">
                  {detailRow.reservadas} uds
                </p>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50/50 p-3">
                <span className="text-[11px] font-semibold text-red-900">
                  No disponibles / Averiadas
                </span>
                <p className="mt-1 font-mono text-xl font-bold text-red-800">
                  {detailRow.noDisponibles} uds
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-[11px] font-semibold text-slate-600">
                  Stock mínimo (alerta)
                </span>
                <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                  {detailRow.stockMinimo} uds
                </p>
                <span className="text-[10px] text-slate-500">
                  Costo unit.: {cop(detailRow.level.unitCost)}
                </span>
              </div>
            </div>

            {canWriteInventory && (
              <div className="mt-4 flex flex-wrap gap-2 border-b border-slate-100 pb-4">
                <button
                  type="button"
                  onClick={() => {
                    const vId = detailRow.level.variantId;
                    const wId = detailRow.level.warehouseId;
                    setDetailLevelId(null);
                    openGuidedModal("ENTRY", vId, wId);
                  }}
                  className="rounded-xl bg-[#192B46] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#111E33]"
                >
                  + Registrar entrada
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const vId = detailRow.level.variantId;
                    const wId = detailRow.level.warehouseId;
                    setDetailLevelId(null);
                    openGuidedModal("MANUAL_EXIT", vId, wId);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  − Registrar salida manual
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const vId = detailRow.level.variantId;
                    const wId = detailRow.level.warehouseId;
                    setDetailLevelId(null);
                    openGuidedModal("ADJUSTMENT", vId, wId);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ⇄ Ajustar inventario
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const vId = detailRow.level.variantId;
                    const wId = detailRow.level.warehouseId;
                    setDetailLevelId(null);
                    openGuidedModal("RETURN", vId, wId);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ↩ Registrar devolución
                </button>
              </div>
            )}

            {/* Historial de Movimientos de este Producto */}
            <div className="mt-4">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Historial de movimientos de este producto ({detailMovements.length})
              </h5>
              {detailMovements.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                  No hay movimientos registrados todavía para este SKU.
                </p>
              ) : (
                <ul className="mt-3 space-y-2 text-xs">
                  {detailMovements.map((m) => (
                    <li
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#192B46]">
                            {m.reference}
                          </span>
                          <strong className="text-slate-900">
                            {MOVEMENT_CATEGORY_LABELS[m.category] ?? m.category}
                          </strong>
                          {m.relatedDocumentRef && (
                            <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900">
                              Ref: {m.relatedDocumentRef}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-slate-700">{m.reason}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Por: <strong>{m.userResponsible}</strong> ·{" "}
                          {new Date(m.timestamp).toLocaleString("es-CO", { timeZone: "UTC" })} · Bodega:{" "}
                          {m.warehouseId}
                        </p>
                      </div>
                      <div className="text-right font-mono">
                        <span
                          className={`block text-sm font-bold ${
                            m.quantityDelta > 0
                              ? "text-emerald-700"
                              : m.quantityDelta < 0
                                ? "text-red-700"
                                : "text-slate-700"
                          }`}
                        >
                          {m.quantityDelta > 0
                            ? `+${m.quantityDelta} uds`
                            : `${m.quantityDelta} uds`}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Disp: {m.previousAvailable} → <strong>{m.newAvailable}</strong>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
