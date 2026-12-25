"use client";

import { useMemo, useState } from "react";
import { ProductCard } from "@/components/products/ProductCard";
import { useSambaPetExperience } from "@/components/storefront/SambaPetExperienceProvider";
import { SearchIcon } from "@/components/ui/Icons";
import { getProductRatingSummary } from "@/lib/reviews/data";
import type { Product } from "@/lib/shopify/types";
import { matchesCanineProductSearch, sortProductsWaterFilterFirst } from "@/lib/utils";

export type PresentationFilter = "ALL" | "UNIT_ONLY" | "BOX_PACK";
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
 * SAMBA PET Interactive Dog Product Catalog Explorer:
 * - Instant search by product title, SKU, reference, category, or dog size/ingredient.
 * - Filters by confirmed dog product category, presentation (unit vs. box), and real-time stock.
 */
export function CatalogExplorerClient({
  products,
  initialCategory = "ALL",
}: CatalogExplorerClientProps) {
  const { openFoodFinder, openDistributorForm } = useSambaPetExperience();
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [searchQuery, setSearchQuery] = useState("");
  const [presentationFilter, setPresentationFilter] = useState<PresentationFilter>("ALL");
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("FEATURED");

  const availableCategories = useMemo(
    () =>
      Array.from(
        new Set(
          products
            .map((p) => p.category ?? p.productType)
            .filter((v): v is string => Boolean(v)),
        ),
      ),
    [products],
  );

  const effectiveCategory =
    selectedCategory === "ALL" || availableCategories.includes(selectedCategory)
      ? selectedCategory
      : "ALL";

  const filteredAndSortedProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matches = products.filter((p) => {
      if (
        effectiveCategory !== "ALL" &&
        (p.category ?? p.productType) !== effectiveCategory
      ) {
        return false;
      }

      if (presentationFilter === "BOX_PACK") {
        const hasBox = p.variants.some((v) => (v.unitsPerPack ?? 1) > 1);
        if (!hasBox) return false;
      } else if (presentationFilter === "UNIT_ONLY") {
        const hasUnit = p.variants.some((v) => (v.unitsPerPack ?? 1) === 1);
        if (!hasUnit) return false;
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

      if (q) {
        const skuBlob = p.variants.map((v) => `${v.sku ?? ""} ${v.title}`).join(" ");
        const haystack =
          `${p.title} ${p.reference ?? ""} ${p.category ?? ""} ${p.description} ${p.ingredients ?? ""} ${p.tags.join(" ")} ${skuBlob}`;
        if (!matchesCanineProductSearch(q, haystack)) return false;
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
    products,
    effectiveCategory,
    presentationFilter,
    onlyInStock,
    searchQuery,
    sortBy,
  ]);

  const hasActiveFilters =
    effectiveCategory !== "ALL" ||
    presentationFilter !== "ALL" ||
    searchQuery.trim() !== "" ||
    onlyInStock ||
    sortBy !== "FEATURED";

  const resetAllFilters = () => {
    setSelectedCategory("ALL");
    setPresentationFilter("ALL");
    setSearchQuery("");
    setOnlyInStock(false);
    setSortBy("FEATURED");
  };

  return (
    <div className="space-y-6">
      <div className="mt-3 rounded-2xl border border-[#192B46]/15 bg-white p-4 shadow-2xs sm:mt-4 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="eyebrow text-[#B94417]">SAMBA PET · Catálogo Confirmado para Perros</p>
              <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#192B46]">
                🚚 Envío gratis pagando en línea · Venta por unidad y por caja mayorista
              </span>
            </div>
            <h1 className="display-m mt-1 text-[#192B46]">
              {effectiveCategory === "ALL"
                ? "Productos Industriales para Perros · Samba Pet"
                : `${effectiveCategory} para Perros · Samba Pet`}
            </h1>
            <p className="mt-1 max-w-2xl text-xs text-[#273447] sm:text-sm">
              Filtra nuestras dos líneas principales: <strong>Alimento Seco</strong> horneado (comida diaria completa) y <strong>Snacks y Galletas</strong> de hígado horneadas (premios y entrenamiento), con peso del empaque, precio por kilo y stock en tiempo real.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openFoodFinder}
              className="btn btn-primary min-h-10 px-4 text-xs"
            >
              🐾 Encuentra su alimento
            </button>
            <button
              type="button"
              onClick={openDistributorForm}
              className="btn btn-secondary min-h-10 px-4 text-xs"
            >
              Quiero ser distribuidor
            </button>
          </div>
        </div>

        {/* Barra de Búsqueda, Presentación, Stock y Ordenamiento */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative sm:col-span-2 lg:col-span-5">
            <label htmlFor="catalog-search-input" className="sr-only">
              Buscar alimentos para perros por nombre, SKU, etapa o ingrediente
            </label>
            <input
              id="catalog-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar alimento seco, galletas de hígado, cachorros, SKU (ej. ALI-001)…"
              className="h-10 w-full rounded-xl border border-[#192B46]/20 bg-[#FFF8F0] pl-3.5 pr-9 text-xs text-[#192B46] placeholder:text-[#273447]/65 focus:border-[#B94417] focus:bg-white focus:outline-none"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#273447]">
              <SearchIcon size={15} />
            </span>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="catalog-presentation-select" className="sr-only">
              Filtrar por presentación
            </label>
            <select
              id="catalog-presentation-select"
              value={presentationFilter}
              onChange={(e) => setPresentationFilter(e.target.value as PresentationFilter)}
              className="h-10 w-full rounded-xl border border-[#192B46]/20 bg-white px-3 text-xs font-semibold text-[#192B46] focus:border-[#B94417] focus:outline-none"
            >
              <option value="ALL">Presentación: Unidad y Caja</option>
              <option value="UNIT_ONLY">Con venta por unidad individual</option>
              <option value="BOX_PACK">Con presentación por caja / pack</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#192B46]/20 bg-white px-3 text-xs font-semibold text-[#192B46]">
              <input
                type="checkbox"
                checked={onlyInStock}
                onChange={(e) => setOnlyInStock(e.target.checked)}
                className="size-3.5 accent-[#B94417]"
              />
              <span className="truncate">Solo en stock</span>
            </label>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="catalog-sort-select" className="sr-only">
              Ordenar productos
            </label>
            <select
              id="catalog-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="h-10 w-full rounded-xl border border-[#192B46]/20 bg-white px-3 text-xs font-semibold text-[#192B46] focus:border-[#B94417] focus:outline-none"
            >
              <option value="FEATURED">Ordenar: Destacados</option>
              <option value="PRICE_ASC">Precio: menor a mayor</option>
              <option value="PRICE_DESC">Precio: mayor a menor</option>
              <option value="NEWEST">Más recientes</option>
            </select>
          </div>
        </div>

        {/* Fila Deslizable de Categorías Confirmadas */}
        <div className="mt-3 flex flex-col justify-between gap-2.5 border-t border-line pt-3 sm:flex-row sm:items-center">
          <div className="no-scrollbar -mx-1 flex snap-x snap-mandatory items-center gap-1.5 overflow-x-auto px-1 py-0.5">
            <span className="mr-1 shrink-0 text-[11px] font-bold uppercase tracking-wider text-[#273447]">
              Categorías:
            </span>
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`shrink-0 snap-start rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveCategory === "ALL"
                  ? "border-[#192B46] bg-[#192B46] text-white"
                  : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]"
              }`}
            >
              Todas ({products.length})
            </button>
            {availableCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 snap-start rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  effectiveCategory === cat
                    ? "border-[#192B46] bg-[#192B46] text-white"
                    : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]"
                }`}
              >
                🐾 {cat}
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 text-xs text-[#273447] sm:justify-end">
            <span>
              Mostrando <strong className="text-[#192B46]">{filteredAndSortedProducts.length}</strong>{" "}
              {filteredAndSortedProducts.length === 1 ? "producto" : "productos"}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="rounded-lg border border-[#B94417]/30 bg-[#FFF8F0] px-2.5 py-1 text-xs font-bold text-[#B94417] transition-colors hover:bg-[#B94417] hover:text-white"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {filteredAndSortedProducts.length === 0 ? (
        <div className="rounded-2xl border border-[#192B46]/15 bg-white py-14 text-center shadow-2xs">
          <p className="display-s text-[#192B46]">
            No encontramos productos para perros con esos filtros.
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs text-[#273447] sm:text-sm">
            Intenta buscar otro término o restablece los filtros para ver todo el catálogo confirmado de Samba Pet.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="btn btn-primary mt-5"
          >
            Ver productos para perros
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
