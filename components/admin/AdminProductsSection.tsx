"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  BUSINESS_LINE_LABELS,
  type BusinessLine,
  type EnterpriseProduct,
  type InventoryLevel,
  type ProductCardVisualConfig,
  type ProductStatus,
  type ProductSustainabilityInfo,
  type Warehouse,
} from "@/lib/commerce/types";
import { getInventoryStatusInfo } from "./AdminInventorySection";
import { sortProductsWaterFilterFirst } from "@/lib/utils";

const PUBLICATION_STATUS_LABELS: Record<
  ProductStatus,
  {
    label: "Publicado" | "Borrador" | "Archivado";
    badgeClass: string;
    description: string;
  }
> = {
  ACTIVE: {
    label: "Publicado",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
    description: "Visible en la tienda pública y disponible para compra según su inventario.",
  },
  DRAFT: {
    label: "Borrador",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-900",
    description: "Guardado en el panel pero oculto al público mientras terminas de prepararlo.",
  },
  ARCHIVED: {
    label: "Archivado",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-700",
    description: "Retirado del catálogo público conservando su historial de ventas y movimientos.",
  },
};

const SUGGESTED_CATEGORIES = [
  "Sistemas de Grifo",
  "Cartuchos y Recambios",
  "Vasos y Bebidas",
  "Platos y Contenedores",
  "Cubiertos y Pitillos",
  "Bolsas y Empaques",
  "Accesorios y Repuestos",
];

function cop(amount: number): string {
  return `$${Math.round(amount).toLocaleString("es-CO")} COP`;
}

export function AdminProductsSection({
  products,
  warehouses,
  inventoryLevels,
  canWriteProducts,
  canWriteInventory,
  isPending,
  openFormRequested,
  onClearOpenFormRequest,
  editProductRequestedId,
  onClearEditProductRequest,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onOpenStockEntryForVariant,
  onDownloadCatalogCsv,
}: {
  products: EnterpriseProduct[];
  warehouses: Warehouse[];
  inventoryLevels: InventoryLevel[];
  canWriteProducts: boolean;
  canWriteInventory: boolean;
  isPending: boolean;
  openFormRequested?: boolean;
  onClearOpenFormRequest?: () => void;
  editProductRequestedId?: string | null;
  onClearEditProductRequest?: () => void;
  onCreateProduct: (input: {
    prefix: "FIL" | "CAR" | "KIT" | "ECO";
    businessLine: BusinessLine;
    title: string;
    description: string;
    category: string;
    presentationTitle: string;
    stockUnitLabel: string;
    status: ProductStatus;
    sku: string;
    purchaseCost: number;
    sellingPrice: number;
    compareAtPrice: number | null;
    initialWarehouseId: string;
    initialStock: number;
    reorderPoint: number;
    images: Array<{ url: string; altText?: string | null }>;
    cardConfig: Partial<ProductCardVisualConfig>;
    sustainability?: Partial<ProductSustainabilityInfo>;
    packVariants?: Array<{
      sku: string;
      title: string;
      sellingPrice: number;
      purchaseCost: number;
      unitsPerPack: number;
    }>;
    technicalSpecs?: string;
    installationGuide?: string;
    capacityInfo?: string;
    manufacturerName?: string | null;
    distributorName?: string | null;
    manufacturerReference?: string | null;
    mercadoLibreUrl?: string | null;
    mercadoLibreEnabled?: boolean;
  }) => Promise<boolean>;
  onUpdateProduct: (input: {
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
    status?: ProductStatus;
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
  }) => Promise<boolean>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onOpenStockEntryForVariant: (variantId: string, warehouseId?: string) => void;
  onDownloadCatalogCsv: () => void;
}) {
  // Catalog filters
  const [search, setSearch] = useState("");
  const [lineFilter, setLineFilter] = useState<"ALL" | BusinessLine>("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ProductStatus>("ALL");

  // Form mode: null = closed, "CREATE" = creating new product, product.id = editing existing product
  const [localFormMode, setFormMode] = useState<"CREATE" | string | null>(
    openFormRequested ? "CREATE" : null,
  );
  const formMode = localFormMode ?? (openFormRequested ? "CREATE" : null);
  const [isDirty, setIsDirty] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // 1. Información básica
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [technicalSpecs, setTechnicalSpecs] = useState("");
  const [installationGuide, setInstallationGuide] = useState("");
  const [capacityInfo, setCapacityInfo] = useState("");

  // 2. Imágenes
  const [images, setImages] = useState<string[]>([
    "/images/products/quavite-chrome-1.webp",
  ]);
  const [newImageUrl, setNewImageUrl] = useState("");
  const [cardBg, setCardBg] = useState("#F4F8FB");
  const [cardScale, setCardScale] = useState(1);
  const [cardPosX, setCardPosX] = useState(50);
  const [cardPosY, setCardPosY] = useState(50);

  // 3. Precio
  const [sellingPrice, setSellingPrice] = useState<number>(189000);
  const [compareAtPrice, setCompareAtPrice] = useState<number>(229000);
  const [purchaseCost, setPurchaseCost] = useState<number>(78000);

  // 4. Inventario, tamaños y variantes con precios independientes por tamaño
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [variantsDraft, setVariantsDraft] = useState<
    Array<{
      id?: string;
      sku: string;
      title: string;
      sellingPrice: number;
      compareAtPrice: number;
      purchaseCost: number;
      stockUnitLabel: string;
      unitsPerPack: number;
    }>
  >([]);
  const [presentationTitle, setPresentationTitle] = useState(
    "Kit Individual (Filtro + Cartucho Aragon)",
  );
  const [stockUnitLabel, setStockUnitLabel] = useState("unidad");
  const [initialWarehouseId, setInitialWarehouseId] = useState(
    warehouses[0]?.id ?? "wh-bog-01",
  );
  const [initialStock, setInitialStock] = useState<number>(25);
  const [reorderPoint, setReorderPoint] = useState<number>(15);
  const [hasPackVariant, setHasPackVariant] = useState(false);
  const [packSku, setPackSku] = useState("");
  const [packTitle, setPackTitle] = useState("Caja Mayorista x 10 Paquetes");
  const [packUnits, setPackUnits] = useState(10);
  const [packPrice, setPackPrice] = useState(168000);
  const [packCost, setPackCost] = useState(92000);

  // 5. Organización
  const [businessLine, setBusinessLine] = useState<BusinessLine>("WATER_FILTERS");
  const [prefix, setPrefix] = useState<"FIL" | "CAR" | "KIT" | "ECO">("FIL");
  const [category, setCategory] = useState("Sistemas de Grifo");
  const [sku, setSku] = useState("");
  const [isCompostable, setIsCompostable] = useState(false);
  const [certStandard, setCertStandard] = useState(
    "ASTM D6400 / EN 13432 · 100% Compostable",
  );
  const [manufacturerName, setManufacturerName] = useState("");
  const [distributorName, setDistributorName] = useState(
    "VIDECOL PRODUCTOS ECOLÓGICOS SAS",
  );
  const [manufacturerReference, setManufacturerReference] = useState("");

  // 6. Publicación y Marketplace
  const [status, setStatus] = useState<ProductStatus>("ACTIVE");
  const [mercadoLibreUrl, setMercadoLibreUrl] = useState("");
  const [mercadoLibreEnabled, setMercadoLibreEnabled] = useState(true);

  const scrollToEditorTop = () => {
    if (typeof window === "undefined") return;
    window.setTimeout(() => {
      const el = document.getElementById("admin-product-editor-form");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }, 60);
  };

  const syncSelectedVariantIntoDraft = (patch: Partial<{
    sku: string;
    title: string;
    sellingPrice: number;
    compareAtPrice: number;
    purchaseCost: number;
    stockUnitLabel: string;
  }>) => {
    setVariantsDraft((prev) => {
      if (prev.length === 0) return prev;
      return prev.map((v, idx) => {
        const isTarget = selectedVariantId ? v.id === selectedVariantId : idx === 0;
        if (!isTarget) return v;
        return { ...v, ...patch };
      });
    });
  };

  const startCreateForm = () => {
    setFormMode("CREATE");
    setIsDirty(false);
    setValidationError(null);
    setTitle("");
    setDescription("");
    setTechnicalSpecs("");
    setInstallationGuide("");
    setCapacityInfo("");
    setBusinessLine("WATER_FILTERS");
    setPrefix("FIL");
    setCategory("Sistemas de Grifo");
    setSku("");
    setPresentationTitle("Unidad Individual");
    setStockUnitLabel("unidad");
    setSellingPrice(189000);
    setCompareAtPrice(229000);
    setPurchaseCost(78000);
    setVariantsDraft([
      {
        id: "new-var-1",
        sku: "",
        title: "Unidad Individual",
        sellingPrice: 189000,
        compareAtPrice: 229000,
        purchaseCost: 78000,
        stockUnitLabel: "unidad",
        unitsPerPack: 1,
      },
    ]);
    setSelectedVariantId("new-var-1");
    setInitialWarehouseId(warehouses[0]?.id ?? "wh-bog-01");
    setInitialStock(25);
    setReorderPoint(15);
    setImages(["/images/products/quavite-chrome-1.webp"]);
    setCardBg("#F4F8FB");
    setCardScale(1);
    setCardPosX(50);
    setCardPosY(50);
    setIsCompostable(false);
    setCertStandard("ASTM D6400 / EN 13432 · 100% Compostable");
    setManufacturerName(
      "Geyser (Tecnología Original Geyser Euro / Cartucho Aragon)",
    );
    setDistributorName("VIDECOL PRODUCTOS ECOLÓGICOS SAS");
    setManufacturerReference("");
    setHasPackVariant(false);
    setPackSku("");
    setStatus("ACTIVE");
    setMercadoLibreUrl("");
    setMercadoLibreEnabled(true);
    scrollToEditorTop();
  };

  const startEditProduct = (prod: EnterpriseProduct, targetVariantId?: string) => {
    const chosenVar =
      (targetVariantId ? prod.variants.find((v) => v.id === targetVariantId) : undefined) ??
      prod.variants[0];
    setFormMode(prod.id);
    setIsDirty(false);
    setValidationError(null);
    setTitle(prod.title);
    setDescription(prod.description);
    setTechnicalSpecs(prod.technicalSpecs ?? "");
    setInstallationGuide(prod.installationGuide ?? "");
    setCapacityInfo(prod.capacityInfo ?? "");
    setBusinessLine(prod.businessLine ?? "WATER_FILTERS");
    setPrefix(
      (prod.reference.split("-")[0] as "FIL" | "CAR" | "KIT" | "ECO") || "FIL",
    );
    setCategory(prod.category);
    setSelectedVariantId(chosenVar?.id ?? "");
    setSku(chosenVar?.sku ?? "");
    setPresentationTitle(chosenVar?.title ?? "Presentación estándar");
    setStockUnitLabel(chosenVar?.stockUnitLabel ?? "unidad");
    setSellingPrice(chosenVar?.sellingPrice ?? 0);
    setCompareAtPrice(chosenVar?.compareAtPrice ?? 0);
    setPurchaseCost(chosenVar?.purchaseCost ?? 0);
    setVariantsDraft(
      prod.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        title: v.title,
        sellingPrice: v.sellingPrice,
        compareAtPrice: v.compareAtPrice ?? 0,
        purchaseCost: v.purchaseCost,
        stockUnitLabel: v.stockUnitLabel ?? "unidad",
        unitsPerPack: v.unitsPerPack ?? 1,
      })),
    );
    setImages(
      prod.images.length > 0
        ? prod.images.map((i) => i.url)
        : ["/images/products/quavite-chrome-1.webp"],
    );
    setCardBg(prod.cardConfig?.backgroundColor ?? "#F4F8FB");
    setCardScale(prod.cardConfig?.imageScale ?? 1);
    setCardPosX(prod.cardConfig?.imagePositionX ?? 50);
    setCardPosY(prod.cardConfig?.imagePositionY ?? 50);
    setIsCompostable(Boolean(prod.sustainability?.isCompostable));
    setCertStandard(
      prod.sustainability?.certificationStandard ??
        "ASTM D6400 / EN 13432 · 100% Compostable",
    );
    setManufacturerName(
      prod.manufacturerName ??
        ((prod.businessLine ?? "WATER_FILTERS") === "ECOLOGICAL_PRODUCTS"
          ? "VIDECOL PRODUCTOS ECOLÓGICOS SAS"
          : "Geyser (Tecnología Original Geyser Euro / Cartucho Aragon)"),
    );
    setDistributorName(
      prod.distributorName ?? "VIDECOL PRODUCTOS ECOLÓGICOS SAS",
    );
    setManufacturerReference(prod.manufacturerReference ?? prod.reference ?? "");
    setStatus(prod.status);
    setMercadoLibreUrl(prod.mercadoLibreUrl ?? "");
    setMercadoLibreEnabled(prod.mercadoLibreEnabled !== false);
    scrollToEditorTop();
  };

  useEffect(() => {
    if (!editProductRequestedId) return;
    const target = products.find((p) => p.id === editProductRequestedId);
    if (target) {
      const id = window.requestAnimationFrame(() => {
        startEditProduct(target);
        onClearEditProductRequest?.();
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [editProductRequestedId, products, onClearEditProductRequest]);

  const handleCloseForm = () => {
    if (
      isDirty &&
      typeof window !== "undefined" &&
      !window.confirm(
        "Tienes cambios sin guardar en este producto. ¿Deseas salir sin guardar?",
      )
    ) {
      return;
    }
    setFormMode(null);
    onClearOpenFormRequest?.();
    setIsDirty(false);
    setValidationError(null);
  };

  const editingProduct = useMemo(() => {
    if (!formMode || formMode === "CREATE") return null;
    return products.find((p) => p.id === formMode) ?? null;
  }, [formMode, products]);

  const getSuggestedBaseRef = (targetPrefix = prefix) => {
    if (editingProduct?.reference) return editingProduct.reference;
    const existingRefs = new Set(
      products.map((p) => p.reference.toUpperCase()),
    );
    const existingSkus = new Set(
      products.flatMap((p) => p.variants.map((v) => v.sku.toUpperCase())),
    );
    let seq = products.length + 1;
    while (
      existingRefs.has(`${targetPrefix}-${String(seq).padStart(3, "0")}`) ||
      existingSkus.has(`${targetPrefix}-${String(seq).padStart(3, "0")}-8OZ`) ||
      existingSkus.has(`${targetPrefix}-${String(seq).padStart(3, "0")}-PEQ`) ||
      existingSkus.has(`${targetPrefix}-${String(seq).padStart(3, "0")}-T1`)
    ) {
      seq++;
    }
    return `${targetPrefix}-${String(seq).padStart(3, "0")}`;
  };

  const estimatedProfit = sellingPrice - purchaseCost;
  const estimatedMarginPercent =
    sellingPrice > 0 ? Math.round((estimatedProfit / sellingPrice) * 1000) / 10 : 0;

  const allCategories = useMemo(() => {
    return Array.from(
      new Set([...SUGGESTED_CATEGORIES, ...products.map((p) => p.category)].filter(Boolean)),
    );
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = products.filter((p) => {
      if (
        p.id === "prod-fil-002" ||
        p.reference === "FIL-002" ||
        p.title.toLowerCase().includes("titanio")
      ) {
        return false;
      }
      const pLine = p.businessLine ?? "WATER_FILTERS";
      if (lineFilter !== "ALL" && pLine !== lineFilter) return false;
      if (categoryFilter !== "ALL" && p.category !== categoryFilter) return false;
      if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
      if (!q) return true;
      const skus = p.variants.map((v) => v.sku).join(" ");
      return `${p.title} ${p.reference} ${skus} ${p.category} ${p.description}`
        .toLowerCase()
        .includes(q);
    });
    return sortProductsWaterFilterFirst(matches);
  }, [products, lineFilter, categoryFilter, statusFilter, search]);

  const handleSaveForm = async (overrideStatus?: ProductStatus) => {
    setValidationError(null);
    const targetStatus = overrideStatus ?? status;

    if (!title.trim() || title.trim().length < 3) {
      setValidationError(
        "Por favor escribe el nombre del producto en la sección 1 (Información básica).",
      );
      return;
    }
    if (sellingPrice <= 0) {
      setValidationError(
        "El precio de venta en la sección 3 (Precio) debe ser mayor a $0 COP.",
      );
      return;
    }
    if (purchaseCost < 0) {
      setValidationError(
        "El costo de compra no puede ser un número negativo.",
      );
      return;
    }

    const effectiveDescription =
      description.trim() ||
      (businessLine === "ECOLOGICAL_PRODUCTS"
        ? "Producto ecológico 100% biodegradable y compostable distribuido por VIDECOL PRODUCTOS ECOLÓGICOS SAS."
        : "Sistema de filtración y purificación de agua con tecnología Geyser Aragon y respaldo oficial VIDECOL.");
    const effectiveSku =
      sku.trim().toUpperCase() ||
      `${prefix}-${String(products.length + 1).padStart(3, "0")}-${Date.now().toString().slice(-3)}`;

    if (formMode === "CREATE") {
      if (initialStock < 0) {
        setValidationError("El inventario inicial de apertura no puede ser negativo.");
        return;
      }
      const existingCatalogSkus = new Set(
        products.flatMap((p) => p.variants.map((v) => v.sku.toUpperCase())),
      );
      const usedInDraft = new Set<string>();
      const ensureUniqueNewSku = (candidate: string, fallbackSuffix: string) => {
        const clean =
          candidate.trim().toUpperCase() ||
          `${getSuggestedBaseRef()}-${fallbackSuffix}`;
        if (!existingCatalogSkus.has(clean) && !usedInDraft.has(clean)) {
          usedInDraft.add(clean);
          return clean;
        }
        let attempt = 2;
        while (
          existingCatalogSkus.has(`${clean}-${attempt}`) ||
          usedInDraft.has(`${clean}-${attempt}`)
        ) {
          attempt++;
        }
        const unique = `${clean}-${attempt}`;
        usedInDraft.add(unique);
        return unique;
      };

      const primaryVar = variantsDraft[0];
      const extraVars = variantsDraft.slice(1);
      const basePrimaryPrice = primaryVar ? primaryVar.sellingPrice : sellingPrice;
      const basePrimaryCost = primaryVar ? primaryVar.purchaseCost : purchaseCost;
      const basePrimaryCompare = primaryVar ? primaryVar.compareAtPrice : compareAtPrice;
      const basePrimaryTitle = primaryVar?.title?.trim() || presentationTitle.trim() || "Unidad Individual";
      const basePrimarySku = ensureUniqueNewSku(
        primaryVar?.sku?.trim() || effectiveSku,
        "T1",
      );

      const combinedExtraPacks = [
        ...extraVars.map((ev, idx) => ({
          sku: ensureUniqueNewSku(
            ev.sku.trim().toUpperCase() || `${basePrimarySku}-T${idx + 2}`,
            `T${idx + 2}`,
          ),
          title: ev.title.trim() || `Tamaño ${idx + 2}`,
          sellingPrice: Math.max(100, Number(ev.sellingPrice) || basePrimaryPrice),
          purchaseCost: Math.max(0, Number(ev.purchaseCost) || basePrimaryCost),
          compareAtPrice:
            ev.compareAtPrice && Number(ev.compareAtPrice) > Number(ev.sellingPrice)
              ? Number(ev.compareAtPrice)
              : null,
          stockUnitLabel: ev.stockUnitLabel?.trim() || stockUnitLabel.trim() || "unidad",
          unitsPerPack: Math.max(1, Number(ev.unitsPerPack) || 1),
        })),
        ...(hasPackVariant && packSku.trim()
          ? [
              {
                sku: ensureUniqueNewSku(packSku.trim().toUpperCase(), "CAJA"),
                title: packTitle.trim() || "Caja Mayorista",
                sellingPrice: packPrice,
                purchaseCost: packCost > 0 ? packCost : basePrimaryCost * packUnits,
                unitsPerPack: Math.max(2, packUnits),
              },
            ]
          : []),
      ];

      const ok = await onCreateProduct({
        prefix,
        businessLine,
        title: title.trim(),
        description: effectiveDescription,
        category: category.trim() || "General",
        presentationTitle: basePrimaryTitle,
        stockUnitLabel: primaryVar?.stockUnitLabel?.trim() || stockUnitLabel.trim() || "unidad",
        status: targetStatus,
        sku: basePrimarySku,
        purchaseCost: basePrimaryCost,
        sellingPrice: basePrimaryPrice,
        compareAtPrice: basePrimaryCompare > basePrimaryPrice ? basePrimaryCompare : null,
        initialWarehouseId,
        initialStock,
        reorderPoint: Math.max(0, reorderPoint),
        images: images.map((url) => ({ url, altText: title.trim() })),
        cardConfig: {
          backgroundColor: cardBg,
          imageScale: cardScale,
          imagePositionX: cardPosX,
          imagePositionY: cardPosY,
          objectFit: "contain",
        },
        sustainability: isCompostable
          ? {
              isCompostable: true,
              compostabilityType: "INDUSTRIAL_COMPOSTABLE",
              certificationStandard: certStandard.trim(),
            }
          : undefined,
        packVariants: combinedExtraPacks.length > 0 ? combinedExtraPacks : undefined,
        technicalSpecs: technicalSpecs.trim() || undefined,
        installationGuide: installationGuide.trim() || undefined,
        capacityInfo: capacityInfo.trim() || undefined,
        manufacturerName: manufacturerName.trim() || null,
        distributorName: distributorName.trim() || null,
        manufacturerReference: manufacturerReference.trim() || null,
        mercadoLibreUrl: mercadoLibreUrl.trim() || null,
        mercadoLibreEnabled,
      });

      if (ok) {
        setIsDirty(false);
        setFormMode(null);
        onClearOpenFormRequest?.();
      }
    } else if (editingProduct) {
      const normalizedVariantsPayload =
        variantsDraft.length > 0
          ? variantsDraft.map((vd, idx) => {
              const isSelected = selectedVariantId
                ? vd.id === selectedVariantId
                : idx === 0;
              const vTitle = isSelected
                ? presentationTitle.trim() || vd.title.trim()
                : vd.title.trim();
              const vSku = isSelected
                ? sku.trim().toUpperCase() || vd.sku.trim().toUpperCase()
                : vd.sku.trim().toUpperCase();
              const vPrice = isSelected ? sellingPrice : vd.sellingPrice;
              const vCost = isSelected ? purchaseCost : vd.purchaseCost;
              const vCompare = isSelected ? compareAtPrice : vd.compareAtPrice;
              const vUnitLabel = isSelected
                ? stockUnitLabel.trim() || vd.stockUnitLabel
                : vd.stockUnitLabel;
              return {
                id: vd.id?.startsWith("new-var-") ? undefined : vd.id,
                sku:
                  vSku ||
                  `${editingProduct.reference}-T${idx + 1}`,
                title: vTitle || `Tamaño / Opción ${idx + 1}`,
                sellingPrice: Math.max(100, Number(vPrice) || 1000),
                purchaseCost: Math.max(0, Number(vCost) || 0),
                compareAtPrice: vCompare > vPrice ? vCompare : null,
                stockUnitLabel: vUnitLabel || "unidad",
                unitsPerPack: Math.max(1, Number(vd.unitsPerPack) || 1),
              };
            })
          : undefined;

      const ok = await onUpdateProduct({
        productId: editingProduct.id,
        variantId: selectedVariantId || editingProduct.variants[0]?.id,
        title: title.trim(),
        businessLine,
        category: category.trim() || "General",
        description: effectiveDescription,
        technicalSpecs: technicalSpecs.trim(),
        installationGuide: installationGuide.trim(),
        capacityInfo: capacityInfo.trim(),
        manufacturerName: manufacturerName.trim() || null,
        distributorName: distributorName.trim() || null,
        manufacturerReference: manufacturerReference.trim() || null,
        status: targetStatus,
        presentationTitle: presentationTitle.trim(),
        stockUnitLabel: stockUnitLabel.trim(),
        sku: effectiveSku,
        sellingPrice,
        purchaseCost,
        compareAtPrice: compareAtPrice > 0 ? compareAtPrice : null,
        variants: normalizedVariantsPayload,
        images: images.map((url) => ({ url, altText: title.trim() })),
        cardConfig: {
          backgroundColor: cardBg,
          imageScale: cardScale,
          imagePositionX: cardPosX,
          imagePositionY: cardPosY,
          objectFit: "contain",
        },
        sustainability: {
          isCompostable,
          compostabilityType: isCompostable ? "INDUSTRIAL_COMPOSTABLE" : null,
          certificationStandard: isCompostable ? certStandard.trim() : null,
        },
        mercadoLibreUrl: mercadoLibreUrl.trim() || null,
        mercadoLibreEnabled,
      });

      if (ok) {
        setIsDirty(false);
        setFormMode(null);
        onClearOpenFormRequest?.();
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado de Productos */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-3 py-1 text-xs font-bold text-[#047857]">
              🛍️ Catálogo de Productos VIDECOL
            </span>
            <h3 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
              ¿Qué productos tengo en la tienda?
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
              Administra tus filtros de agua, cartuchos de recambio y productos ecológicos. Crea productos paso a paso, edita descripciones o precios y controla cuáles están publicados en la tienda.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canWriteProducts && (
              <button
                type="button"
                onClick={() => {
                  if (formMode === "CREATE") {
                    handleCloseForm();
                  } else {
                    startCreateForm();
                  }
                }}
                className="rounded-xl bg-[#047857] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#065F46]"
              >
                {formMode === "CREATE" ? "✕ Cerrar formulario" : "+ Crear producto"}
              </button>
            )}
            <button
              type="button"
              onClick={onDownloadCatalogCsv}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              ↓ Exportar catálogo (CSV)
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          FORMULARIO DE CREACIÓN / EDICIÓN ORGANIZADO EN 6 SECCIONES CLARAS
         ===================================================================== */}
      {formMode !== null && canWriteProducts && (
        <div
          id="admin-product-editor-form"
          className="scroll-mt-20 rounded-2xl border-2 border-[#047857]/30 bg-white p-5 shadow-md sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#047857] px-3 py-0.5 text-xs font-bold text-white">
                  {formMode === "CREATE" ? "Crear nuevo producto" : `Editando ${editingProduct?.reference ?? "producto"}`}
                </span>
                {isDirty && (
                  <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-0.5 text-xs font-semibold text-amber-900">
                    ● Tienes cambios sin guardar
                  </span>
                )}
              </div>
              <h4 className="mt-1.5 text-base font-bold text-slate-900 sm:text-lg">
                {formMode === "CREATE"
                  ? "Completa los datos del producto en 6 pasos sencillos"
                  : `Editar ficha de: ${editingProduct?.title ?? ""}`}
              </h4>
            </div>
            <button
              type="button"
              onClick={handleCloseForm}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              ✕ Cancelar y cerrar
            </button>
          </div>

          {validationError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs font-semibold text-red-800"
            >
              ⚠ {validationError}
            </div>
          )}

          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-8">
              {/* SECCIÓN 1: INFORMACIÓN BÁSICA */}
              <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
                <h5 className="text-sm font-bold text-slate-900">
                  1. Información básica
                </h5>
                <p className="text-xs text-slate-500">
                  Nombre claro y descripción detallada que verán tus clientes en la tarjeta y en la página del producto.
                </p>

                <div className="mt-3.5 space-y-4">
                  <div>
                    <label
                      htmlFor="prod-form-title"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Nombre del producto *
                    </label>
                    <input
                      id="prod-form-title"
                      type="text"
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Ejemplo: Filtro Purificador de Agua para Llave de Cocina · Geyser Euro o Vasos Compostables 12 oz"
                      className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-slate-900 focus:border-[#047857] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prod-form-desc"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Descripción principal para el cliente *
                    </label>
                    <textarea
                      id="prod-form-desc"
                      rows={3}
                      value={description}
                      onChange={(e) => {
                        setDescription(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Ejemplo: Explica qué incluye el producto, sus materiales, beneficios principales, resistencia o capacidad de filtración..."
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs leading-relaxed text-slate-900 focus:border-[#047857] focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                        Materiales / Especificaciones
                      </label>
                      <input
                        type="text"
                        value={technicalSpecs}
                        onChange={(e) => {
                          setTechnicalSpecs(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="Ej. Polímero Aragon + carbón de coco"
                        className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-slate-900 focus:border-[#047857] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                        Guía de uso / Instalación
                      </label>
                      <input
                        type="text"
                        value={installationGuide}
                        onChange={(e) => {
                          setInstallationGuide(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="Ej. Instalación en 2 min sin herramientas"
                        className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-slate-900 focus:border-[#047857] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                        Capacidad / Rendimiento
                      </label>
                      <input
                        type="text"
                        value={capacityInfo}
                        onChange={(e) => {
                          setCapacityInfo(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="Ej. 3.000 litros o 8 oz / 12 oz"
                        className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-slate-900 focus:border-[#047857] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* SECCIÓN 2: ORGANIZACIÓN */}
              <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
                <h5 className="text-sm font-bold text-slate-900">
                  2. Organización y categoría
                </h5>
                <p className="text-xs text-slate-500">
                  Ubica el producto en su línea y categoría para que los clientes lo encuentren fácilmente en la tienda.
                </p>

                <div className="mt-3.5 grid gap-3.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                      Línea de negocio *
                    </label>
                    <select
                      value={businessLine}
                      onChange={(e) => {
                        const nextLine = e.target.value as BusinessLine;
                        setBusinessLine(nextLine);
                        setIsDirty(true);
                        if (formMode === "CREATE") {
                          if (nextLine === "ECOLOGICAL_PRODUCTS") {
                            setPrefix("ECO");
                            setCategory("Vasos y Bebidas");
                            setPresentationTitle("Paquete x 50 Unidades");
                            setStockUnitLabel("paquete x 50 uds");
                            setCardBg("#ECFDF5");
                            setImages(["/images/products/eco-vasos-bagazo.svg"]);
                            setIsCompostable(true);
                            setManufacturerName("VIDECOL PRODUCTOS ECOLÓGICOS SAS");
                          } else {
                            setPrefix("FIL");
                            setCategory("Sistemas de Grifo");
                            setPresentationTitle("Kit Individual (Filtro + Cartucho)");
                            setStockUnitLabel("unidad");
                            setCardBg("#F4F8FB");
                            setImages(["/images/products/quavite-chrome-1.webp"]);
                            setIsCompostable(false);
                            setManufacturerName(
                              "Geyser (Tecnología Original Geyser Euro / Cartucho Aragon)",
                            );
                          }
                        }
                      }}
                      className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#047857] focus:outline-none"
                    >
                      <option value="WATER_FILTERS">💧 Filtros de agua y cartuchos</option>
                      <option value="ECOLOGICAL_PRODUCTS">🌱 Desechables ecológicos</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                      Tipo de referencia
                    </label>
                    <select
                      value={prefix}
                      disabled={formMode !== "CREATE"}
                      onChange={(e) => {
                        setPrefix(e.target.value as "FIL" | "CAR" | "KIT" | "ECO");
                        setIsDirty(true);
                      }}
                      className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#047857] focus:outline-none disabled:opacity-60"
                    >
                      <option value="FIL">FIL · Purificador / Filtro</option>
                      <option value="CAR">CAR · Cartucho de recambio</option>
                      <option value="KIT">KIT · Pack o Kit familiar</option>
                      <option value="ECO">ECO · Producto ecológico</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                      Categoría del producto *
                    </label>
                    <input
                      list="videcol-categories-datalist"
                      value={category}
                      onChange={(e) => {
                        setCategory(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Ej. Vasos y Bebidas, Bolsas y Empaques..."
                      className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-slate-900 focus:border-[#047857] focus:outline-none"
                    />
                    <datalist id="videcol-categories-datalist">
                      {allCategories.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-emerald-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#047857]">
                        ✓ Autenticidad Técnica y Origen del Producto (Visible en la página del producto)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Personaliza qué aparece en el bloque &ldquo;Fabricante / Tecnología&rdquo;, &ldquo;Comercializador en Colombia&rdquo;, &ldquo;Ref&rdquo; y &ldquo;Especificación / Norma Documentada&rdquo;.
                      </p>
                    </div>
                    <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#047857]">
                      Ref: {manufacturerReference.trim() || editingProduct?.reference || `VID-${prefix}-001`}
                    </span>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        Fabricante / Tecnología
                      </label>
                      <input
                        type="text"
                        value={manufacturerName}
                        onChange={(e) => {
                          setManufacturerName(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder={
                          businessLine === "ECOLOGICAL_PRODUCTS"
                            ? "VIDECOL PRODUCTOS ECOLÓGICOS SAS"
                            : "Geyser (Tecnología Original Geyser Euro / Cartucho Aragon)"
                        }
                        className="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#047857] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        Comercializador en Colombia
                      </label>
                      <input
                        type="text"
                        value={distributorName}
                        onChange={(e) => {
                          setDistributorName(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="VIDECOL PRODUCTOS ECOLÓGICOS SAS"
                        className="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#047857] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        Referencia Técnica (Ref:)
                      </label>
                      <input
                        type="text"
                        value={manufacturerReference}
                        onChange={(e) => {
                          setManufacturerReference(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="Ej. VID-ECO-006 o FIL-001"
                        className="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs font-semibold text-slate-900 focus:border-[#047857] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <label className="flex items-center gap-2 text-xs font-semibold text-emerald-950">
                      <input
                        type="checkbox"
                        checked={isCompostable}
                        onChange={(e) => {
                          setIsCompostable(e.target.checked);
                          setIsDirty(true);
                        }}
                        className="size-4 accent-[#047857]"
                      />
                      <span>
                        Mostrar Especificación / Norma Documentada (Sello biodegradable / técnico)
                      </span>
                    </label>
                    {isCompostable && (
                      <input
                        type="text"
                        value={certStandard}
                        onChange={(e) => {
                          setCertStandard(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="Ejemplo: ASTM D6400 / EN 13432 · 100% Compostable"
                        className="mt-2 h-9 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-slate-900 focus:border-[#047857] focus:outline-none"
                      />
                    )}
                  </div>
                </div>
              </section>

              {/* SECCIÓN 3: IMÁGENES (Soporta 5 o más fotos por producto) */}
              <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900">
                      3. Galería de Imágenes del Producto ({images.length} fotos configuradas)
                    </h5>
                    <p className="text-xs text-slate-500">
                      Puedes subir 5 o más fotos a la vez desde tu computador o pegar enlaces. La primera imagen (#1) es la portada y las demás aparecen en el carrusel interactivo.
                    </p>
                  </div>
                  <span className="rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-bold text-[#047857]">
                    Carrusel de {images.length} {images.length === 1 ? "vista" : "vistas"}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    placeholder="Pegar ruta /images/filtro-imagenes/producto-1.webp o https://..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newImageUrl.trim()) return;
                      setImages((prev) => [...prev, newImageUrl.trim()]);
                      setNewImageUrl("");
                      setIsDirty(true);
                    }}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    + Agregar enlace
                  </button>
                  <label className="cursor-pointer rounded-xl bg-[#047857] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#065F46]">
                    📷 Subir 1 o varias fotos (5+)
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        const fileList = e.target.files ? Array.from(e.target.files) : [];
                        if (fileList.length === 0) return;
                        fileList.forEach((file) => {
                          const reader = new FileReader();
                          reader.onload = () => {
                            if (typeof reader.result === "string") {
                              setImages((prev) => [...prev, reader.result as string]);
                              setIsDirty(true);
                            }
                          };
                          reader.readAsDataURL(file);
                        });
                      }}
                    />
                  </label>
                </div>

                {/* Accesos rápidos a las galerías oficiales cargadas en el proyecto */}
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-semibold text-slate-600">Cargar galería rápida:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setImages([
                        "/images/filtro-imagenes/producto-1.webp",
                        "/images/filtro-imagenes/producto-2.webp",
                        "/images/filtro-imagenes/producto-3.webp",
                        "/images/filtro-imagenes/producto-4.webp",
                        "/images/filtro-imagenes/producto-5.webp",
                      ]);
                      setIsDirty(true);
                    }}
                    className="rounded-lg border border-emerald-300 bg-[#ECFDF5] px-2.5 py-1 font-semibold text-[#047857] hover:bg-[#D1FAE5]"
                  >
                    💧 5 Fotos Purificador Grifo (producto-1 a 5)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImages([
                        "/images/cartucho-filtro/cartucho.webp",
                        "/images/cartucho-filtro/cartucho-2.webp",
                        "/images/cartucho-filtro/cartucho-3.webp",
                        "/images/cartucho-filtro/cartucho-4.webp",
                      ]);
                      setIsDirty(true);
                    }}
                    className="rounded-lg border border-emerald-300 bg-[#ECFDF5] px-2.5 py-1 font-semibold text-[#047857] hover:bg-[#D1FAE5]"
                  >
                    🔄 4 Fotos Cartucho Aragon (cartucho 1 a 4)
                  </button>
                </div>

                <ul className="mt-3 space-y-1.5">
                  {images.map((imgUrl, idx) => (
                    <li
                      key={`${imgUrl.slice(0, 20)}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={imgUrl}
                          alt={`Imagen ${idx + 1}`}
                          className="size-8 shrink-0 rounded border border-slate-200 object-contain p-0.5"
                        />
                        <span className="truncate font-mono text-[11px] text-slate-600">
                          {idx === 0 ? "★ Portada: " : `#${idx + 1}: `}
                          {imgUrl.startsWith("data:") ? "Foto subida desde computador" : imgUrl}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            setImages((prev) => {
                              const copy = [...prev];
                              const tmp = copy[idx - 1];
                              copy[idx - 1] = copy[idx];
                              copy[idx] = tmp;
                              return copy;
                            });
                            setIsDirty(true);
                          }}
                          className="rounded border border-slate-200 px-2 py-0.5 text-xs disabled:opacity-40"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === images.length - 1}
                          onClick={() => {
                            setImages((prev) => {
                              const copy = [...prev];
                              const tmp = copy[idx + 1];
                              copy[idx + 1] = copy[idx];
                              copy[idx] = tmp;
                              return copy;
                            });
                            setIsDirty(true);
                          }}
                          className="rounded border border-slate-200 px-2 py-0.5 text-xs disabled:opacity-40"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          disabled={images.length <= 1}
                          onClick={() => {
                            setImages((prev) => prev.filter((_, i) => i !== idx));
                            setIsDirty(true);
                          }}
                          className="rounded border border-red-200 px-2 py-0.5 text-xs font-bold text-red-600 disabled:opacity-40"
                        >
                          Eliminar
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-200/80 pt-3 text-xs">
                  <span className="font-semibold text-slate-700">Fondo de tarjeta:</span>
                  {[
                    { hex: "#ECFDF5", name: "Verde suave" },
                    { hex: "#F4F8FB", name: "Azul agua" },
                    { hex: "#FFFFFF", name: "Blanco" },
                    { hex: "#FEF3C7", name: "Kraft" },
                  ].map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => {
                        setCardBg(preset.hex);
                        setIsDirty(true);
                      }}
                      style={{ backgroundColor: preset.hex }}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        cardBg === preset.hex
                          ? "border-[#047857] ring-2 ring-[#047857]/30"
                          : "border-slate-300"
                      }`}
                    >
                      {preset.name}
                    </button>
                  ))}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-600">
                      Zoom ({cardScale.toFixed(2)}x):
                    </span>
                    <input
                      type="range"
                      min={0.8}
                      max={1.25}
                      step={0.05}
                      value={cardScale}
                      onChange={(e) => {
                        setCardScale(Number(e.target.value));
                        setIsDirty(true);
                      }}
                      className="w-24"
                    />
                  </div>
                </div>
              </section>

              {/* SECCIÓN 4: PRECIO Y OFERTA (ANTES Y DESPUÉS) */}
              <section className="rounded-2xl border border-emerald-700/25 bg-[#ECFDF5]/40 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900">
                      4. Precio y Oferta (Antes y Después) en COP
                    </h5>
                    <p className="text-xs text-slate-600">
                      Configura el <strong>Precio Antes (tachado)</strong> y el <strong>Precio en Oferta (Después / Ahora)</strong> para mostrar el descuento automático en la tienda.
                    </p>
                  </div>
                  {compareAtPrice > sellingPrice && sellingPrice > 0 && (
                    <span className="rounded-full bg-[#047857] px-3 py-1 text-xs font-extrabold text-white shadow-2xs">
                      🔥 Oferta activa: -
                      {Math.round(((compareAtPrice - sellingPrice) / compareAtPrice) * 100)}% OFF
                    </span>
                  )}
                </div>

                {/* Botones rápidos de porcentaje de oferta */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Aplicar oferta rápida:
                  </span>
                  {[10, 15, 20, 25, 30].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        if (sellingPrice <= 0) return;
                        const computedBefore =
                          Math.round(sellingPrice / (1 - pct / 100) / 100) * 100;
                        setCompareAtPrice(computedBefore);
                        setIsDirty(true);
                      }}
                      className="rounded-lg border border-[#047857]/30 bg-white px-2.5 py-1 text-[11px] font-bold text-[#047857] transition-colors hover:bg-[#047857] hover:text-white"
                    >
                      Oferta -{pct}%
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setCompareAtPrice(0);
                      setIsDirty(true);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Sin oferta
                  </button>
                </div>

                <div className="mt-3.5 grid items-start gap-3.5 sm:grid-cols-3">
                  <div className="flex flex-col">
                    <label
                      htmlFor="prod-form-compare"
                      className="mb-1.5 block truncate text-xs font-bold text-slate-700"
                    >
                      1. Precio ANTES (Tachado)
                    </label>
                    <input
                      id="prod-form-compare"
                      type="number"
                      min={0}
                      value={compareAtPrice}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setCompareAtPrice(val);
                        syncSelectedVariantIntoDraft({ compareAtPrice: val });
                        setIsDirty(true);
                      }}
                      placeholder="Ej. 229000"
                      className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-700 focus:border-[#047857] focus:outline-none"
                    />
                    <span className="mt-1 block truncate text-[11px] text-slate-500">
                      Tachado: {compareAtPrice > 0 ? cop(compareAtPrice) : "$0 COP"}
                    </span>
                  </div>

                  <div className="flex flex-col">
                    <label
                      htmlFor="prod-form-price"
                      className="mb-1.5 block truncate text-xs font-bold text-[#047857]"
                    >
                      2. Precio AHORA (Venta) *
                    </label>
                    <input
                      id="prod-form-price"
                      type="number"
                      min={100}
                      value={sellingPrice}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSellingPrice(val);
                        syncSelectedVariantIntoDraft({ sellingPrice: val });
                        setIsDirty(true);
                      }}
                      className="h-11 w-full rounded-xl border-2 border-[#047857] bg-white px-3.5 font-mono text-sm font-extrabold text-slate-900 focus:outline-none"
                    />
                    <span className="mt-1 block truncate text-[11px] font-semibold text-[#047857]">
                      Paga el cliente: {cop(sellingPrice)}
                    </span>
                  </div>

                  <div className="flex flex-col">
                    <label
                      htmlFor="prod-form-cost"
                      className="mb-1.5 block truncate text-xs font-bold text-slate-700"
                    >
                      3. Costo Interno (COP)
                    </label>
                    <input
                      id="prod-form-cost"
                      type="number"
                      min={0}
                      value={purchaseCost}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPurchaseCost(val);
                        syncSelectedVariantIntoDraft({ purchaseCost: val });
                        setIsDirty(true);
                      }}
                      className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-[#047857] focus:outline-none"
                    />
                    <span className="mt-1 block truncate text-[11px] text-slate-500">
                      Costo interno para margen
                    </span>
                  </div>
                </div>

                {/* Vista previa en vivo del bloque de Oferta Antes / Después */}
                <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-emerald-300 bg-white p-3.5 text-xs shadow-2xs sm:flex-row sm:items-center">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#047857]">
                      Vista Previa de Oferta en Tienda
                    </span>
                    <div className="mt-1 flex flex-wrap items-center gap-2.5">
                      {compareAtPrice > sellingPrice && (
                        <span className="font-mono text-xs text-slate-400 line-through">
                          Antes: {cop(compareAtPrice)}
                        </span>
                      )}
                      <strong className="font-mono text-base font-extrabold text-slate-900">
                        Ahora: {cop(sellingPrice)}
                      </strong>
                      {compareAtPrice > sellingPrice && (
                        <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#047857]">
                          Ahorra {cop(compareAtPrice - sellingPrice)} (-
                          {Math.round(((compareAtPrice - sellingPrice) / compareAtPrice) * 100)}%)
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 sm:border-t-0 sm:pt-0">
                    <span className="text-slate-600">
                      Ganancia neta:{" "}
                      <strong className="font-mono text-slate-900">
                        {cop(estimatedProfit)}
                      </strong>
                    </span>
                    <span className="rounded-full bg-[#ECFDF5] px-2.5 py-1 font-mono font-bold text-[#047857]">
                      Margen: {estimatedMarginPercent}%
                    </span>
                  </div>
                </div>
              </section>

              {/* SECCIÓN 5: INVENTARIO, TAMAÑOS (8 OZ / 12 OZ / BOLSAS) Y PRECIOS POR TAMAÑO */}
              <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900">
                      5. Tamaños, Presentaciones (8 oz, 12 oz, Bolsas) y Precios por Tamaño
                    </h5>
                    <p className="text-xs text-slate-500">
                      Cada tamaño o presentación tiene su propio precio de venta, precio antes (tachado), costo interno y SKU. Si el cliente cambia de tamaño en la tienda, el precio cambia automáticamente.
                    </p>
                  </div>
                  <span className="rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-bold text-[#047857]">
                    {variantsDraft.length} {variantsDraft.length === 1 ? "tamaño configurado" : "tamaños configurados"}
                  </span>
                </div>

                {/* Plantillas rápidas de Tamaños para Vasos (8 oz y 12 oz) y Bolsas (Pequeña, Mediana, Grande) */}
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-white p-3 text-xs">
                  <span className="font-bold text-slate-700">Plantillas rápidas de tamaños:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const baseRef = getSuggestedBaseRef();
                      const nextList = [
                        {
                          id: variantsDraft[0]?.id ?? "new-var-8oz",
                          sku: `${baseRef}-8OZ`,
                          title: "Vaso 8 oz (Paquete x 50 Unidades)",
                          sellingPrice: 15900,
                          compareAtPrice: 18900,
                          purchaseCost: 7800,
                          stockUnitLabel: "paquete x 50 uds (8 oz)",
                          unitsPerPack: 1,
                        },
                        {
                          id: variantsDraft[1]?.id ?? "new-var-12oz",
                          sku: `${baseRef}-12OZ`,
                          title: "Vaso 12 oz (Paquete x 50 Unidades)",
                          sellingPrice: 18500,
                          compareAtPrice: 22000,
                          purchaseCost: 9200,
                          stockUnitLabel: "paquete x 50 uds (12 oz)",
                          unitsPerPack: 1,
                        },
                        {
                          id: variantsDraft[2]?.id ?? "new-var-c500",
                          sku: `${baseRef}-C500`,
                          title: "Caja Institucional 12 oz x 10 Paquetes (500 Unidades)",
                          sellingPrice: 168000,
                          compareAtPrice: 185000,
                          purchaseCost: 92000,
                          stockUnitLabel: "caja x 10 paquetes (500 uds)",
                          unitsPerPack: 10,
                        },
                      ];
                      setVariantsDraft(nextList);
                      setSelectedVariantId(nextList[0]!.id!);
                      setSku(nextList[0]!.sku);
                      setPresentationTitle(nextList[0]!.title);
                      setStockUnitLabel(nextList[0]!.stockUnitLabel);
                      setSellingPrice(nextList[0]!.sellingPrice);
                      setCompareAtPrice(nextList[0]!.compareAtPrice);
                      setPurchaseCost(nextList[0]!.purchaseCost);
                      setIsDirty(true);
                    }}
                    className="rounded-lg border border-emerald-300 bg-[#ECFDF5] px-2.5 py-1.5 font-bold text-[#047857] hover:bg-[#D1FAE5]"
                  >
                    🥤 Vasos: 8 oz ($15.900) + 12 oz ($18.500) + Caja x 500
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const baseRef = getSuggestedBaseRef();
                      const nextList = [
                        {
                          id: variantsDraft[0]?.id ?? "new-var-peq",
                          sku: `${baseRef}-PEQ`,
                          title: "Tamaño Pequeña 20x30 cm (Rollo x 100 Bolsas)",
                          sellingPrice: 22900,
                          compareAtPrice: 26900,
                          purchaseCost: 11000,
                          stockUnitLabel: "rollo x 100 bolsas (20x30 cm)",
                          unitsPerPack: 1,
                        },
                        {
                          id: variantsDraft[1]?.id ?? "new-var-med",
                          sku: `${baseRef}-MED`,
                          title: "Tamaño Mediana 30x40 cm (Rollo x 100 Bolsas)",
                          sellingPrice: 29900,
                          compareAtPrice: 34900,
                          purchaseCost: 14500,
                          stockUnitLabel: "rollo x 100 bolsas (30x40 cm)",
                          unitsPerPack: 1,
                        },
                        {
                          id: variantsDraft[2]?.id ?? "new-var-gra",
                          sku: `${baseRef}-GRA`,
                          title: "Tamaño Grande 50x70 cm (Rollo x 100 Bolsas)",
                          sellingPrice: 44900,
                          compareAtPrice: 52000,
                          purchaseCost: 22000,
                          stockUnitLabel: "rollo x 100 bolsas (50x70 cm)",
                          unitsPerPack: 1,
                        },
                      ];
                      setVariantsDraft(nextList);
                      setSelectedVariantId(nextList[0]!.id!);
                      setSku(nextList[0]!.sku);
                      setPresentationTitle(nextList[0]!.title);
                      setStockUnitLabel(nextList[0]!.stockUnitLabel);
                      setSellingPrice(nextList[0]!.sellingPrice);
                      setCompareAtPrice(nextList[0]!.compareAtPrice);
                      setPurchaseCost(nextList[0]!.purchaseCost);
                      setIsDirty(true);
                    }}
                    className="rounded-lg border border-emerald-300 bg-[#ECFDF5] px-2.5 py-1.5 font-bold text-[#047857] hover:bg-[#D1FAE5]"
                  >
                    🛍️ Bolsas: Pequeña 20x30 + Mediana 30x40 + Grande 50x70
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const baseRef = editingProduct?.reference ?? prefix;
                      const nextIdx = variantsDraft.length + 1;
                      const newId = `new-var-${Date.now().toString().slice(-4)}-${nextIdx}`;
                      const newItem = {
                        id: newId,
                        sku: `${baseRef}-T${nextIdx}`,
                        title: `Nuevo Tamaño / Opción ${nextIdx}`,
                        sellingPrice: sellingPrice > 0 ? sellingPrice : 25000,
                        compareAtPrice: compareAtPrice > 0 ? compareAtPrice : 30000,
                        purchaseCost: purchaseCost > 0 ? purchaseCost : 12000,
                        stockUnitLabel: stockUnitLabel || "unidad",
                        unitsPerPack: 1,
                      };
                      setVariantsDraft((prev) => [...prev, newItem]);
                      setSelectedVariantId(newId);
                      setSku(newItem.sku);
                      setPresentationTitle(newItem.title);
                      setStockUnitLabel(newItem.stockUnitLabel);
                      setSellingPrice(newItem.sellingPrice);
                      setCompareAtPrice(newItem.compareAtPrice);
                      setPurchaseCost(newItem.purchaseCost);
                      setIsDirty(true);
                    }}
                    className="rounded-lg bg-[#047857] px-3 py-1.5 font-bold text-white hover:bg-[#065F46]"
                  >
                    + Agregar nuevo tamaño con su propio precio
                  </button>
                </div>

                {/* Lista Interactiva de Todos los Tamaños y sus Precios Independientes */}
                <div className="mt-3.5 space-y-2.5">
                  {variantsDraft.map((vd, idx) => {
                    const isSelected = selectedVariantId
                      ? vd.id === selectedVariantId
                      : idx === 0;
                    return (
                      <div
                        key={vd.id ?? `vd-${idx}`}
                        onClick={() => {
                          if (!isSelected) {
                            setSelectedVariantId(vd.id ?? "");
                            setSku(vd.sku);
                            setPresentationTitle(vd.title);
                            setStockUnitLabel(vd.stockUnitLabel);
                            setSellingPrice(vd.sellingPrice);
                            setCompareAtPrice(vd.compareAtPrice);
                            setPurchaseCost(vd.purchaseCost);
                          }
                        }}
                        className={`rounded-xl border p-3.5 transition-all ${
                          isSelected
                            ? "border-2 border-[#047857] bg-[#ECFDF5]/60 shadow-2xs"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                            <span className="rounded bg-[#047857] px-2 py-0.5 font-mono text-[10px] text-white">
                              TAMAÑO #{idx + 1}
                            </span>
                            <span>{vd.title || `Opción ${idx + 1}`}</span>
                            {isSelected && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-[#047857]">
                                ● Editando arriba en Vista Previa
                              </span>
                            )}
                          </span>
                          {variantsDraft.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const remaining = variantsDraft.filter((_, i) => i !== idx);
                                setVariantsDraft(remaining);
                                if (isSelected && remaining[0]) {
                                  setSelectedVariantId(remaining[0].id ?? "");
                                  setSku(remaining[0].sku);
                                  setPresentationTitle(remaining[0].title);
                                  setStockUnitLabel(remaining[0].stockUnitLabel);
                                  setSellingPrice(remaining[0].sellingPrice);
                                  setCompareAtPrice(remaining[0].compareAtPrice);
                                  setPurchaseCost(remaining[0].purchaseCost);
                                }
                                setIsDirty(true);
                              }}
                              className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-100"
                            >
                              ✕ Quitar este tamaño
                            </button>
                          )}
                        </div>

                        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-12">
                          <div className="sm:col-span-2 lg:col-span-4">
                            <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                              Tamaño o Presentación *
                            </label>
                            <input
                              type="text"
                              value={vd.title}
                              onChange={(e) => {
                                const val = e.target.value;
                                setVariantsDraft((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, title: val } : item,
                                  ),
                                );
                                if (isSelected) setPresentationTitle(val);
                                setIsDirty(true);
                              }}
                              placeholder="Ej. Vaso 8 oz (Paquete x 50) o Bolsa 30x40 cm"
                              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#047857] focus:outline-none"
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="mb-1.5 block truncate text-xs font-bold text-[#047857]">
                              Precio Venta (COP) *
                            </label>
                            <input
                              type="number"
                              min={100}
                              value={vd.sellingPrice}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setVariantsDraft((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, sellingPrice: val } : item,
                                  ),
                                );
                                if (isSelected) setSellingPrice(val);
                                setIsDirty(true);
                              }}
                              className="h-10 w-full rounded-xl border-2 border-[#047857] bg-white px-3 font-mono text-xs font-extrabold text-slate-900 focus:outline-none"
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                              Precio Antes (COP)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={vd.compareAtPrice}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setVariantsDraft((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, compareAtPrice: val } : item,
                                  ),
                                );
                                if (isSelected) setCompareAtPrice(val);
                                setIsDirty(true);
                              }}
                              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-700 focus:border-[#047857] focus:outline-none"
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                              Costo Interno (COP)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={vd.purchaseCost}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setVariantsDraft((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, purchaseCost: val } : item,
                                  ),
                                );
                                if (isSelected) setPurchaseCost(val);
                                setIsDirty(true);
                              }}
                              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-700 focus:border-[#047857] focus:outline-none"
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                              Código SKU
                            </label>
                            <input
                              type="text"
                              value={vd.sku}
                              onChange={(e) => {
                                const val = e.target.value.toUpperCase();
                                setVariantsDraft((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, sku: val } : item,
                                  ),
                                );
                                if (isSelected) setSku(val);
                                setIsDirty(true);
                              }}
                              placeholder="Ej. ECO-001-8OZ"
                              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs uppercase text-slate-800 focus:border-[#047857] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {formMode === "CREATE" ? (
                  <>
                    <div className="mt-4 grid items-end gap-3.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                          Inventario inicial (unidades)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={initialStock}
                          onChange={(e) => {
                            setInitialStock(Number(e.target.value));
                            setIsDirty(true);
                          }}
                          className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-xs font-bold text-slate-900 focus:border-[#047857] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                          Bodega inicial
                        </label>
                        <select
                          value={initialWarehouseId}
                          onChange={(e) => {
                            setInitialWarehouseId(e.target.value);
                            setIsDirty(true);
                          }}
                          className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#047857] focus:outline-none"
                        >
                          {warehouses.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.city} ({w.code})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1.5 block truncate text-xs font-semibold text-slate-700">
                          Alerta de stock mínimo
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={reorderPoint}
                          onChange={(e) => {
                            setReorderPoint(Number(e.target.value));
                            setIsDirty(true);
                          }}
                          className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-xs text-slate-900 focus:border-[#047857] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="mt-3 border-t border-slate-200/80 pt-3">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={hasPackVariant}
                          onChange={(e) => {
                            setHasPackVariant(e.target.checked);
                            setIsDirty(true);
                          }}
                          className="size-4 accent-[#047857]"
                        />
                        <span>
                          Agregar también presentación en Pack o Caja Mayorista (descuenta automáticamente del mismo inventario base)
                        </span>
                      </label>
                      {hasPackVariant && (
                        <div className="mt-3 grid gap-3 sm:grid-cols-4">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              SKU del Pack
                            </label>
                            <input
                              type="text"
                              value={packSku}
                              onChange={(e) => setPackSku(e.target.value.toUpperCase())}
                              placeholder="Ej. ECO-005-C10"
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Nombre del Pack
                            </label>
                            <input
                              type="text"
                              value={packTitle}
                              onChange={(e) => setPackTitle(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Unidades por Pack
                            </label>
                            <input
                              type="number"
                              min={2}
                              value={packUnits}
                              onChange={(e) => setPackUnits(Number(e.target.value))}
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Precio del Pack (COP)
                            </label>
                            <input
                              type="number"
                              min={100}
                              value={packPrice}
                              onChange={(e) => setPackPrice(Number(e.target.value))}
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-[#ECFDF5]/60 p-3.5 text-xs">
                    <div>
                      <strong className="text-slate-900">
                        ¿Necesitas sumar mercancía que llegó o ajustar las existencias de este producto?
                      </strong>
                      <p className="mt-0.5 text-slate-600">
                        Las entradas futuras se registran como movimientos de inventario para que siempre sepas quién cambió el stock, cuándo y por qué.
                      </p>
                    </div>
                    {canWriteInventory && editingProduct && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenStockEntryForVariant(
                            selectedVariantId || editingProduct.variants[0]?.id || "",
                          )
                        }
                        className="rounded-xl bg-[#047857] px-3.5 py-2 font-bold text-white hover:bg-[#065F46]"
                      >
                        + Registrar entrada de stock →
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* SECCIÓN 6: PUBLICACIÓN */}
              <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
                <h5 className="text-sm font-bold text-slate-900">
                  6. Estado de publicación en la tienda
                </h5>
                <p className="text-xs text-slate-500">
                  Elige si el producto debe verse inmediatamente en la tienda pública o guardarse como borrador.
                </p>

                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  {(["ACTIVE", "DRAFT", "ARCHIVED"] as ProductStatus[]).map((stKey) => {
                    const info = PUBLICATION_STATUS_LABELS[stKey];
                    const selected = status === stKey;
                    return (
                      <button
                        key={stKey}
                        type="button"
                        onClick={() => {
                          setStatus(stKey);
                          setIsDirty(true);
                        }}
                        className={`rounded-xl border p-3 text-left text-xs transition-all ${
                          selected
                            ? "border-[#047857] bg-[#ECFDF5] ring-2 ring-[#047857]/25"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${info.badgeClass}`}
                          >
                            {info.label}
                          </span>
                          {selected && (
                            <span className="font-bold text-[#047857]">✓ Activo</span>
                          )}
                        </div>
                        <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                          {info.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Enlace opcional a Mercado Libre */}
                <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h6 className="text-xs font-bold text-slate-900">
                        Enlace externo a Mercado Libre (Opcional)
                      </h6>
                      <p className="text-[11px] text-slate-600">
                        Si este producto tiene publicación activa en Mercado Libre, pega aquí la URL oficial (`https://www.mercadolibre.com.co/...`).
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={mercadoLibreEnabled}
                        onChange={(e) => {
                          setMercadoLibreEnabled(e.target.checked);
                          setIsDirty(true);
                        }}
                        className="size-4 accent-[#047857]"
                      />
                      <span>Mostrar bloque en página de producto</span>
                    </label>
                  </div>
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="url"
                      value={mercadoLibreUrl}
                      onChange={(e) => {
                        setMercadoLibreUrl(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="https://www.mercadolibre.com.co/filtro-purificador-de-agua-para-llave-de-cocina--geyser/..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-[#047857] focus:outline-none"
                    />
                    {mercadoLibreUrl.trim() && (
                      <a
                        href={mercadoLibreUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 rounded-xl border border-amber-300 bg-[#FFE600] px-3 py-2 text-center text-xs font-bold text-slate-900 hover:bg-[#F5DC00]"
                      >
                        Probar enlace ↗
                      </a>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex flex-col-reverse items-stretch justify-end gap-2.5 border-t border-slate-200 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  <button
                    type="button"
                    onClick={handleCloseForm}
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleSaveForm("DRAFT")}
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
                  >
                    Guardar como Borrador
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleSaveForm(status)}
                    className="w-full rounded-xl bg-[#047857] px-5 py-2.5 text-center text-xs font-bold text-white shadow-xs hover:bg-[#065F46] disabled:opacity-50 sm:w-auto"
                  >
                    {isPending
                      ? "Guardando..."
                      : formMode === "CREATE"
                        ? status === "ACTIVE"
                          ? "✓ Crear y publicar en tienda"
                          : `✓ Crear producto (${PUBLICATION_STATUS_LABELS[status].label})`
                        : `💾 Guardar cambios (${PUBLICATION_STATUS_LABELS[status].label})`}
                  </button>
                </div>
              </section>
            </div>

            {/* Columna Derecha: Vista Previa en Vivo de la Tarjeta de Tienda */}
            <div className="lg:col-span-4">
              <div className="sticky top-24 rounded-2xl border border-dashed border-emerald-700/40 bg-slate-50/80 p-4">
                <p className="mb-3 text-center text-xs font-bold uppercase tracking-wider text-[#047857]">
                  Vista previa en la tienda pública
                </p>
                <div className="mx-auto max-w-[300px] rounded-2xl border border-emerald-900/15 bg-white p-4 shadow-sm">
                  <div
                    style={{ backgroundColor: cardBg }}
                    className="relative aspect-square w-full overflow-hidden rounded-xl border border-emerald-900/10"
                  >
                    <div
                      style={{ transform: `scale(${cardScale})` }}
                      className="flex h-full w-full items-center justify-center p-4"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={images[0] || "/images/products/quavite-chrome-1.webp"}
                        alt={title || "Vista previa de producto"}
                        style={{
                          objectFit: "contain",
                          objectPosition: `${cardPosX}% ${cardPosY}%`,
                        }}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="absolute inset-x-2.5 top-2.5 flex items-center justify-between">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          businessLine === "ECOLOGICAL_PRODUCTS"
                            ? "bg-[#047857] text-white"
                            : "bg-white/95 text-[#047857]"
                        }`}
                      >
                        {businessLine === "ECOLOGICAL_PRODUCTS"
                          ? "🌱 Desechables ecológicos"
                          : "💧 Filtros de agua"}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${PUBLICATION_STATUS_LABELS[status].badgeClass}`}
                      >
                        {PUBLICATION_STATUS_LABELS[status].label}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono font-bold text-[#047857]">
                        {sku || `${prefix}-NUEVO`}
                      </span>
                      <span className="text-slate-500">{category || "Categoría"}</span>
                    </div>
                    <p className="line-clamp-2 text-sm font-bold text-slate-900">
                      {title || "Nombre del producto VIDECOL"}
                    </p>
                    <p className="line-clamp-3 text-xs leading-relaxed text-slate-600">
                      {description ||
                        "Aquí se verá la descripción clara de tu producto para los compradores."}
                    </p>
                    {isCompostable && certStandard.trim() && (
                      <div className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900">
                        ♻️ {certStandard}
                      </div>
                    )}
                    <p className="text-xs text-slate-600">
                      Presentación: <strong>{presentationTitle}</strong>
                    </p>
                    <div className="flex items-baseline justify-between border-t border-slate-100 pt-2">
                      <span className="text-[11px] text-slate-500">Precio COP</span>
                      <div>
                        {compareAtPrice > sellingPrice && (
                          <span className="mr-1.5 text-xs text-slate-400 line-through">
                            {cop(compareAtPrice)}
                          </span>
                        )}
                        <span className="font-mono text-base font-bold text-slate-900">
                          {cop(sellingPrice)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          LISTADO DEL CATÁLOGO DE PRODUCTOS (FILTRABLE Y ADAPTABLE A MÓVIL)
         ===================================================================== */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="sm:col-span-2">
            <label
              htmlFor="catalog-search"
              className="block text-xs font-semibold text-slate-700"
            >
              Buscar producto por nombre, SKU o referencia
            </label>
            <input
              id="catalog-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ej. Geyser Euro, FIL-001, Vasos, Bolsas..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 focus:border-[#047857] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Línea de negocio
            </label>
            <select
              value={lineFilter}
              onChange={(e) => setLineFilter(e.target.value as "ALL" | BusinessLine)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL">Todas las líneas ({products.length})</option>
              <option value="WATER_FILTERS">💧 Filtros de agua</option>
              <option value="ECOLOGICAL_PRODUCTS">🌱 Desechables ecológicos</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Categoría
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL">Todas las categorías</option>
              {Array.from(new Set(products.map((p) => p.category))).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Estado de publicación
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | ProductStatus)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL">Todos (Publicados, Borradores, Archivados)</option>
              <option value="ACTIVE">Publicado</option>
              <option value="DRAFT">Borrador</option>
              <option value="ARCHIVED">Archivado</option>
            </select>
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <p className="text-sm font-bold text-slate-900">
              No hay productos que coincidan con los filtros seleccionados
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setLineFilter("ALL");
                setCategoryFilter("ALL");
                setStatusFilter("ALL");
              }}
              className="mt-3 rounded-xl bg-[#047857] px-4 py-2 text-xs font-bold text-white"
            >
              Mostrar todos los productos
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {filteredProducts.map((prod) => {
              const bLine = prod.businessLine ?? "WATER_FILTERS";
              const pubInfo = PUBLICATION_STATUS_LABELS[prod.status];
              const prodLevels = inventoryLevels.filter((l) => l.productId === prod.id);
              const totalAvailable = prodLevels.reduce((s, l) => s + l.available, 0);
              const totalReserved = prodLevels.reduce(
                (s, l) => s + l.committed + l.reserved,
                0,
              );
              const totalOnHand = prodLevels.reduce((s, l) => s + l.onHand, 0);
              const minReorder = prodLevels[0]?.reorderPoint ?? 15;
              const stockStatus = getInventoryStatusInfo(totalAvailable, minReorder);

              return (
                <div
                  key={prod.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 transition-colors hover:border-slate-300 sm:p-5"
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                    <div className="flex items-start gap-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={
                          prod.images[0]?.url || "/images/products/quavite-chrome-1.webp"
                        }
                        alt={prod.title}
                        style={{
                          backgroundColor:
                            prod.cardConfig?.backgroundColor ?? "#F4F8FB",
                        }}
                        className="size-16 shrink-0 rounded-xl border border-slate-200 object-contain p-1.5 sm:size-20"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                            {prod.reference}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${pubInfo.badgeClass}`}
                          >
                            {pubInfo.label}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${stockStatus.badgeClass}`}
                          >
                            {stockStatus.label}: {totalAvailable} disponibles para vender
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                            {bLine === "ECOLOGICAL_PRODUCTS" ? "🌱 " : "💧 "}
                            {BUSINESS_LINE_LABELS[bLine]} · {prod.category}
                          </span>
                        </div>

                        <h4 className="mt-1.5 text-base font-bold text-slate-900">
                          {prod.title}
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {prod.description}
                        </p>
                      </div>
                    </div>

                    {/* Acciones claras del producto (Cuadrícula 2 columnas en celular, fila en tablet/escritorio) */}
                    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center lg:shrink-0">
                      {canWriteProducts && (
                        <button
                          type="button"
                          onClick={() => startEditProduct(prod)}
                          className="rounded-xl bg-[#047857] px-3.5 py-2 text-center text-xs font-bold text-white hover:bg-[#065F46]"
                        >
                          ✎ Editar producto
                        </button>
                      )}
                      {canWriteInventory && prod.variants[0] && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenStockEntryForVariant(prod.variants[0]!.id)
                          }
                          className="rounded-xl border border-emerald-700/35 bg-emerald-50 px-3.5 py-2 text-center text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                        >
                          + Registrar entrada
                        </button>
                      )}
                      {canWriteProducts && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            onUpdateProduct({
                              productId: prod.id,
                              status: prod.status === "ACTIVE" ? "DRAFT" : "ACTIVE",
                            })
                          }
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {prod.status === "ACTIVE"
                            ? "Pasar a Borrador"
                            : "✓ Publicar en tienda"}
                        </button>
                      )}
                      {prod.status === "ACTIVE" && (
                        <Link
                          href={`/products/${prod.handle}`}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-xs font-semibold text-[#047857] hover:bg-slate-50"
                        >
                          Ver en tienda ↗
                        </Link>
                      )}
                      {canWriteProducts && prod.status !== "ARCHIVED" && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            onUpdateProduct({
                              productId: prod.id,
                              status: "ARCHIVED",
                            })
                          }
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-xs font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          Archivar
                        </button>
                      )}
                      {canWriteProducts && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => onDeleteProduct(prod.id)}
                          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Presentaciones, Precios y Existencias por Variante */}
                  <div className="mt-4 grid gap-2.5 border-t border-slate-200/80 pt-3 sm:grid-cols-2 lg:grid-cols-3">
                    {prod.variants.map((v) => {
                      const bom = prod.bundleComponents.filter(
                        (b) => b.bundleVariantId === v.id,
                      );
                      return (
                        <div
                          key={v.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-xs"
                        >
                          <div>
                            <span className="font-mono font-bold text-[#047857]">
                              {v.sku}
                            </span>
                            <p className="font-semibold text-slate-900">{v.title}</p>
                            <p className="text-[11px] text-slate-500">
                              Costo: {cop(v.purchaseCost)} · Margen: {v.profitMarginPercent}%
                              {bom.length > 0 && " · Pack compuesto"}
                            </p>
                          </div>
                          <div className="text-right">
                            {v.compareAtPrice && v.compareAtPrice > v.sellingPrice && (
                              <span className="mb-0.5 inline-block rounded-full bg-[#047857] px-2 py-0.2 font-mono text-[10px] font-extrabold text-white">
                                🔥 -{Math.round(((v.compareAtPrice - v.sellingPrice) / v.compareAtPrice) * 100)}%
                              </span>
                            )}
                            {v.compareAtPrice && v.compareAtPrice > v.sellingPrice && (
                              <span className="block font-mono text-[11px] text-slate-400 line-through">
                                Antes: {cop(v.compareAtPrice)}
                              </span>
                            )}
                            <span className="block font-mono text-sm font-extrabold text-slate-900">
                              Ahora: {cop(v.sellingPrice)}
                            </span>
                            {canWriteProducts && (
                              <button
                                type="button"
                                onClick={() => startEditProduct(prod, v.id)}
                                className="mt-1 inline-block text-[11px] font-bold text-[#047857] hover:underline"
                              >
                                ✏️ Editar oferta / precio
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-xs">
                      <div>
                        <span className="text-[11px] font-semibold text-slate-500">
                          Resumen de inventario del producto
                        </span>
                        <p className="mt-0.5 text-slate-700">
                          Existencias: <strong>{totalOnHand}</strong> · Reservadas:{" "}
                          <strong>{totalReserved}</strong>
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] font-semibold text-[#047857]">
                          Disponibles
                        </span>
                        <strong className="font-mono text-base font-bold text-[#047857]">
                          {totalAvailable} uds
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
