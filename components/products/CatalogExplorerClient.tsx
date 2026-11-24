"use client";

import { useEffect, useMemo, useState } from "react";
import { ProductCard } from "@/components/products/ProductCard";
import { CheckIcon, SearchIcon } from "@/components/ui/Icons";
import { getProductRatingSummary } from "@/lib/reviews/data";
import type { Product } from "@/lib/shopify/types";
import { sortProductsWaterFilterFirst } from "@/lib/utils";

export type PriceBand = "ALL" | "UNDER_100K" | "100K_TO_220K" | "OVER_220K";
export type SortOption =
  | "FEATURED"
  | "PRICE_ASC"
  | "PRICE_DESC"
  | "RATING_DESC"
  | "NEWEST";

export interface CatalogExplorerClientProps {
  products: Product[];
  initialLine?: "ALL" | "WATER_FILTERS" | "ECOLOGICAL_PRODUCTS";
  initialCategory?: string;
}

/**
 * Phase 8 & 9 — VIDECOL Interactive Catalog Explorer:
 * - Instant search by product title, SKU, reference, category, or description.
 * - Filters by business line, category, COP price range, and real-time stock availability.
 * - Sorts by featured/popularity, price ascending/descending, verified rating, and newest.
 * - Renders an equal-height responsive 3-column grid (`items-stretch` + `flex h-full`).
 */
export function CatalogExplorerClient({
  products,
  initialLine = "ALL",
  initialCategory = "ALL",
}: CatalogExplorerClientProps) {
  const [selectedLine, setSelectedLine] = useState<
    "ALL" | "WATER_FILTERS" | "ECOLOGICAL_PRODUCTS"
  >(initialLine);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [searchQuery, setSearchQuery] = useState("");
  const [priceBand, setPriceBand] = useState<PriceBand>("ALL");
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("FEATURED");
  const [couponInput, setCouponInput] = useState("VIDECOL5");
  const [couponApplied, setCouponApplied] = useState(false);

  useEffect(() => {
    const syncCoupon = () => {
      try {
        const saved = window.sessionStorage.getItem("videcol_active_coupon_v1") ?? "";
        setCouponApplied(saved.trim().toUpperCase() === "VIDECOL5");
      } catch {
        // Ignore storage error
      }
    };
    const rafId = window.requestAnimationFrame(syncCoupon);
    window.addEventListener("videcol-coupon-change", syncCoupon);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("videcol-coupon-change", syncCoupon);
    };
  }, []);

  const waterFilterProducts = useMemo(
    () =>
      products.filter((p) => (p.businessLine ?? "WATER_FILTERS") === "WATER_FILTERS"),
    [products],
  );
  const ecologicalProducts = useMemo(
    () => products.filter((p) => p.businessLine === "ECOLOGICAL_PRODUCTS"),
    [products],
  );

  const lineFilteredProducts = useMemo(() => {
    if (selectedLine === "WATER_FILTERS") return waterFilterProducts;
    if (selectedLine === "ECOLOGICAL_PRODUCTS") return ecologicalProducts;
    return products;
  }, [products, selectedLine, waterFilterProducts, ecologicalProducts]);

  const availableCategories = useMemo(
    () =>
      Array.from(
        new Set(
          lineFilteredProducts
            .map((p) => p.category ?? p.productType)
            .filter((v): v is string => Boolean(v)),
        ),
      ),
    [lineFilteredProducts],
  );

  const effectiveCategory =
    selectedCategory === "ALL" || availableCategories.includes(selectedCategory)
      ? selectedCategory
      : "ALL";

  const filteredAndSortedProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matches = lineFilteredProducts.filter((p) => {
      if (
        effectiveCategory !== "ALL" &&
        (p.category ?? p.productType) !== effectiveCategory
      ) {
        return false;
      }

      if (onlyInStock) {
        const totalStock = p.totalAvailableStock ?? 0;
        const anyVariantAvailable = p.variants.some(
          (v) => v.availableForSale && (v.availableQuantity ?? 1) > 0,
        );
        if (!p.availableForSale && totalStock <= 0 && !anyVariantAvailable) {
          return false;
        }
      }

      const minPrice = Number(p.priceRange.minVariantPrice.amount ?? 0);
      if (priceBand === "UNDER_100K" && minPrice > 100000) return false;
      if (
        priceBand === "100K_TO_220K" &&
        (minPrice < 100000 || minPrice > 220000)
      ) {
        return false;
      }
      if (priceBand === "OVER_220K" && minPrice <= 220000) return false;

      if (q) {
        const skuBlob = p.variants.map((v) => `${v.sku ?? ""} ${v.title}`).join(" ");
        const haystack =
          `${p.title} ${p.reference ?? ""} ${p.category ?? ""} ${p.description} ${p.tags.join(" ")} ${skuBlob}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const sorted = sortProductsWaterFilterFirst(matches);
    if (sortBy === "PRICE_ASC") {
      sorted.sort(
        (a, b) =>
          Number(a.priceRange.minVariantPrice.amount) -
          Number(b.priceRange.minVariantPrice.amount),
      );
    } else if (sortBy === "PRICE_DESC") {
      sorted.sort(
        (a, b) =>
          Number(b.priceRange.minVariantPrice.amount) -
          Number(a.priceRange.minVariantPrice.amount),
      );
    } else if (sortBy === "RATING_DESC") {
      sorted.sort((a, b) => {
        const rA = getProductRatingSummary(a.handle, a.reviewSummary);
        const rB = getProductRatingSummary(b.handle, b.reviewSummary);
        if (rB.rating !== rA.rating) return rB.rating - rA.rating;
        return rB.count - rA.count;
      });
    } else if (sortBy === "NEWEST") {
      return sortProductsWaterFilterFirst([...matches].reverse());
    }

    return sorted;
  }, [
    lineFilteredProducts,
    effectiveCategory,
    onlyInStock,
    priceBand,
    searchQuery,
    sortBy,
  ]);

  const hasActiveFilters =
    selectedLine !== "ALL" ||
    effectiveCategory !== "ALL" ||
    searchQuery.trim() !== "" ||
    priceBand !== "ALL" ||
    onlyInStock ||
    sortBy !== "FEATURED";

  const resetAllFilters = () => {
    setSelectedLine("ALL");
    setSelectedCategory("ALL");
    setSearchQuery("");
    setPriceBand("ALL");
    setOnlyInStock(false);
    setSortBy("FEATURED");
  };

  return (
    <div className="space-y-6">
      {/* Banner Interactivo de Bono VIDECOL5 en el Catálogo (Solo visible cuando no está en Desechables Ecológicos) */}
      {selectedLine !== "ECOLOGICAL_PRODUCTS" && (
      <div className="mt-3 rounded-2xl border-2 border-[#047857] bg-gradient-to-r from-[#ECFDF5] via-white to-[#ECFDF5] p-4 shadow-sm sm:mt-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#047857] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                🎟️ Bono Exclusivo en Filtro de Agua
              </span>
              <span className="rounded-lg border border-dashed border-[#047857] bg-white px-2.5 py-0.5 font-mono text-xs font-black text-[#047857]">
                VIDECOL5
              </span>
            </div>
            <p className="mt-1 text-sm font-bold text-ink">
              {couponApplied
                ? "✓ Bono VIDECOL5 activo en el Purificador de Grifo: queda en $303.999 COP (ahorras -$16.000 COP)"
                : "Aplica el código VIDECOL5 aquí para comprar tu Filtro Purificador a $303.999 COP (Antes $319.999)"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder="VIDECOL5"
              aria-label="Código de bono para filtros"
              className="h-10 w-36 rounded-xl border border-[#047857]/40 bg-white px-3 font-mono text-xs font-bold uppercase text-ink focus:border-[#047857] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                try {
                  window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
                  window.dispatchEvent(
                    new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }),
                  );
                } catch {
                  // Ignore storage error
                }
                setCouponInput("VIDECOL5");
                setCouponApplied(true);
                setSelectedLine("WATER_FILTERS");
              }}
              className="btn h-10 shrink-0 bg-[#047857] px-4 text-xs font-extrabold text-white hover:bg-[#065F46]"
            >
              {couponApplied ? (
                <>
                  <CheckIcon size={14} />
                  <span>Bono Aplicado</span>
                </>
              ) : (
                <span>Aplicar Bono -5%</span>
              )}
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Panel Consolidado de Búsqueda, Líneas, Categorías, Precios y Ordenamiento */}
      <div className="mt-3 rounded-2xl border border-[#047857]/20 bg-white p-4 shadow-2xs sm:mt-4 sm:p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="eyebrow text-[#047857]">VIDECOL · Catálogo Oficial</p>
              <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                🚚 Envío gratis pagando en línea · Pago Contra Entrega en toda Colombia
              </span>
            </div>
            <h1 className="display-m mt-1 text-ink">
              {selectedLine === "WATER_FILTERS"
                ? "Filtros de Agua y Cartuchos Originales"
                : selectedLine === "ECOLOGICAL_PRODUCTS"
                  ? "Desechables Ecológicos y Compostables"
                  : "Catálogo Oficial VIDECOL"}
            </h1>
            <p className="mt-1 max-w-2xl text-xs text-mute sm:text-sm">
              {selectedLine === "WATER_FILTERS"
                ? "Purificador de grifo VIDECOL (Tecnología Geyser Euro) en cromo quirúrgico con cartuchos originales Geyser Aragon de 3.000 L."
                : selectedLine === "ECOLOGICAL_PRODUCTS"
                  ? "Desechables ecológicos 100% biodegradables y compostables: vasos, contenedores en bagazo de caña, cubiertos CPLA y bolsas de fécula de maíz."
                  : "Explora nuestras dos líneas de negocio con precios en pesos colombianos (COP) y disponibilidad en tiempo real."}
            </p>
          </div>

          {/* Selector Principal de Línea de Negocio (Deslizable en Mobile y Tablet) */}
          <div
            role="tablist"
            aria-label="Línea de negocio"
            className="no-scrollbar -mx-1 flex w-full snap-x snap-mandatory items-center gap-2 overflow-x-auto px-1 pb-1 lg:w-auto lg: pb-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedLine === "ALL"}
              onClick={() => {
                setSelectedLine("ALL");
                setSelectedCategory("ALL");
              }}
              className={`shrink-0 snap-start rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                selectedLine === "ALL"
                  ? "border-[#047857] bg-[#047857] text-white shadow-2xs"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
              }`}
            >
              Todas las líneas ({products.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedLine === "WATER_FILTERS"}
              onClick={() => {
                setSelectedLine("WATER_FILTERS");
                setSelectedCategory("ALL");
              }}
              className={`shrink-0 snap-start rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                selectedLine === "WATER_FILTERS"
                  ? "border-[#047857] bg-[#047857] text-white shadow-2xs"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
              }`}
            >
              💧 Filtros de agua ({waterFilterProducts.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedLine === "ECOLOGICAL_PRODUCTS"}
              onClick={() => {
                setSelectedLine("ECOLOGICAL_PRODUCTS");
                setSelectedCategory("ALL");
              }}
              className={`shrink-0 snap-start rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                selectedLine === "ECOLOGICAL_PRODUCTS"
                  ? "border-[#047857] bg-[#047857] text-white shadow-2xs"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
              }`}
            >
              🌱 Desechables ecológicos ({ecologicalProducts.length})
            </button>
          </div>
        </div>

        {/* Barra de Búsqueda, Stock y Ordenamiento (Sin selector de rangos de precio) */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative sm:col-span-2 lg:col-span-7">
            <label htmlFor="catalog-search-input" className="sr-only">
              Buscar por nombre, SKU o categoría
            </label>
            <input
              id="catalog-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre, SKU (ej. FIL-001), categoría o beneficio…"
              className="h-10 w-full rounded-xl border border-emerald-950/15 bg-bone/60 pl-3.5 pr-9 text-xs text-ink placeholder:text-mute focus:border-[#047857] focus:bg-white focus:outline-none"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-mute">
              <SearchIcon size={15} />
            </span>
          </div>

          <div className="lg:col-span-2">
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-emerald-950/15 bg-white px-3 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={onlyInStock}
                onChange={(e) => setOnlyInStock(e.target.checked)}
                className="size-3.5 accent-[#047857]"
              />
              <span className="truncate">Solo disponibles</span>
            </label>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="catalog-sort-select" className="sr-only">
              Ordenar productos
            </label>
            <select
              id="catalog-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="h-10 w-full rounded-xl border border-emerald-950/15 bg-white px-3 text-xs font-semibold text-ink focus:border-[#047857] focus:outline-none"
            >
              <option value="FEATURED">Ordenar: Destacados</option>
              <option value="PRICE_ASC">Precio: menor a mayor</option>
              <option value="PRICE_DESC">Precio: mayor a menor</option>
              <option value="RATING_DESC">Mejor calificados</option>
              <option value="NEWEST">Más recientes</option>
            </select>
          </div>
        </div>

        {/* Fila Deslizable de Categorías y Contador de Resultados (Mobile, Tablet & Desktop) */}
        <div className="mt-3 flex flex-col justify-between gap-2.5 border-t border-line pt-3 sm:flex-row sm:items-center">
          <div className="no-scrollbar -mx-1 flex snap-x snap-mandatory items-center gap-1.5 overflow-x-auto px-1 py-0.5">
            <span className="mr-1 shrink-0 text-[11px] font-bold uppercase tracking-wider text-mute">
              Categoría:
            </span>
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`shrink-0 snap-start rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveCategory === "ALL"
                  ? "border-[#047857] bg-[#047857] text-white"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
              }`}
            >
              Todas ({lineFilteredProducts.length})
            </button>
            {availableCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 snap-start rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  effectiveCategory === cat
                    ? "border-[#047857] bg-[#047857] text-white"
                    : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 text-xs text-mute sm:justify-end">
            <span>
              Mostrando <strong className="text-ink">{filteredAndSortedProducts.length}</strong>{" "}
              {filteredAndSortedProducts.length === 1 ? "producto" : "productos"}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="rounded-lg border border-[#047857]/30 bg-[#ECFDF5] px-2.5 py-1 text-xs font-bold text-[#047857] transition-colors hover:bg-[#047857] hover:text-white"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Cuadrícula de Productos con Altura 100% Uniforme (1 col Mobile, 2 col Tablet, 3 col Desktop) */}
      {filteredAndSortedProducts.length === 0 ? (
        <div className="rounded-2xl border border-emerald-950/12 bg-white py-14 text-center shadow-2xs">
          <p className="display-s text-ink">
            No encontramos productos con esos filtros.
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs text-mute sm:text-sm">
            Intenta buscar con otro término o restablece los filtros para ver todo el catálogo oficial de VIDECOL.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="btn btn-primary mt-5"
          >
            Restablecer todos los filtros
          </button>
        </div>
      ) : (
        <div
          data-testid="catalog-product-grid"
          className="grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 lg:gap-7"
        >
          {filteredAndSortedProducts.map((product, index) => (
            <div key={product.id} className="flex h-full w-full">
              <ProductCard product={product} priority={index < 3} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
