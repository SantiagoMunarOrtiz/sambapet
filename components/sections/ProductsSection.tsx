"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ProductCard } from "@/components/products/ProductCard";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import type { Collection, Product } from "@/lib/shopify/types";

/**
 * Sección 04 — Catálogo Dual VIDECOL:
 * 1. Filtros de agua y cartuchos de recambio (WATER_FILTERS)
 * 2. Productos ecológicos y compostables (ECOLOGICAL_PRODUCTS)
 */
export function ProductsSection({
  products,
  collections,
}: {
  products: Product[];
  collections: Collection[];
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [selectedLine, setSelectedLine] = useState<
    "ALL" | "WATER_FILTERS" | "ECOLOGICAL_PRODUCTS"
  >("ALL");

  const filteredProducts = useMemo(() => {
    if (selectedLine === "ALL") return products;
    return products.filter(
      (p) => (p.businessLine ?? "WATER_FILTERS") === selectedLine,
    );
  }, [products, selectedLine]);

  const waterCount = useMemo(
    () =>
      products.filter((p) => (p.businessLine ?? "WATER_FILTERS") === "WATER_FILTERS")
        .length,
    [products],
  );
  const ecoCount = useMemo(
    () => products.filter((p) => p.businessLine === "ECOLOGICAL_PRODUCTS").length,
    [products],
  );

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const q = gsap.utils.selector(sectionRef);

      gsap.fromTo(
        q("[data-prod-heading]"),
        { yPercent: 108, opacity: 0 },
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.95,
          stagger: 0.08,
          ease: EASE.expo,
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top 80%",
            once: true,
          },
        },
      );

      gsap.fromTo(
        q("[data-prod-card]"),
        { opacity: 0, y: 32 },
        {
          opacity: 1,
          y: 0,
          duration: 0.85,
          stagger: 0.12,
          ease: EASE.out,
          scrollTrigger: {
            trigger: q("[data-prod-grid]")[0],
            start: "top 82%",
            once: true,
          },
        },
      );
    },
    { scope: sectionRef },
  );

  return (
    <section
      ref={sectionRef}
      id="products"
      aria-labelledby="products-heading"
      className="relative w-full max-w-full overflow-hidden bg-bone py-14 text-ink sm:py-20 md:py-28"
    >
      <div className="container-x">
        <div className="flex flex-col items-start justify-between gap-5 border-b border-line pb-8 md:flex-row md:items-end md:pb-12">
          <div>
            <p className="eyebrow text-[#047857]">02 · Catálogo Oficial VIDECOL</p>
            <h2 id="products-heading" className="display-l mt-2.5 text-ink sm:mt-3">
              <span className="block overflow-hidden pb-1">
                <span data-prod-heading className="block">
                  Filtros de Agua y
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-prod-heading className="block">
                  Desechables Ecológicos.
                </span>
              </span>
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-mute">
              Dos líneas de negocio para tu hogar o empresa: purificadores de agua Geyser Aragon y línea de desechables ecológicos 100% compostables VIDECOL.
            </p>
          </div>

          <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row md:flex-wrap md:items-center">
            <Link
              href="/products?linea=WATER_FILTERS"
              className="btn btn-ghost w-full border-emerald-800/30 text-xs text-ink md:w-auto"
            >
              💧 Filtros de agua ({waterCount})
            </Link>
            <Link
              href="/products?linea=ECOLOGICAL_PRODUCTS"
              className="btn btn-ghost w-full border-emerald-800/30 text-xs text-emerald-900 md:w-auto"
            >
              🌱 Desechables ecológicos ({ecoCount})
            </Link>
            <Link
              href="/products"
              className="btn arrow-link w-full bg-[#047857] text-white hover:bg-[#065f46] md:w-auto"
            >
              Ver Catálogo Completo <ArrowRight />
            </Link>
          </div>
        </div>

        {/* Selector Consolidado de Línea de Negocio */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#047857]/20 bg-white p-3.5 shadow-2xs">
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto" role="tablist" aria-label="Filtrar por línea de negocio">
            <button
              type="button"
              role="tab"
              aria-selected={selectedLine === "ALL"}
              onClick={() => setSelectedLine("ALL")}
              className={`rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                selectedLine === "ALL"
                  ? "border-[#047857] bg-[#047857] text-white shadow-xs"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
              }`}
            >
              Todas las líneas ({products.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedLine === "WATER_FILTERS"}
              onClick={() => setSelectedLine("WATER_FILTERS")}
              className={`rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                selectedLine === "WATER_FILTERS"
                  ? "border-[#047857] bg-[#047857] text-white shadow-xs"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
              }`}
            >
              💧 Filtros de agua ({waterCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedLine === "ECOLOGICAL_PRODUCTS"}
              onClick={() => setSelectedLine("ECOLOGICAL_PRODUCTS")}
              className={`rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                selectedLine === "ECOLOGICAL_PRODUCTS"
                  ? "border-[#047857] bg-[#047857] text-white shadow-xs"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
              }`}
            >
              🌱 Desechables ecológicos ({ecoCount})
            </button>
          </div>

          <p className="text-xs font-medium text-[#047857]">
            🚚 Envío gratis pagando en línea. Contraentrega con costo de envío informado antes de confirmar.
          </p>
        </div>

        {/* Grid de Productos: 1 sola columna en móvil (<768px), 2 en tablet, 3 en escritorio con altura uniforme */}
        <div
          data-prod-grid
          className="mt-8 grid grid-cols-1 items-stretch gap-6 md:mt-12 md:grid-cols-2 md:gap-8 lg:grid-cols-3"
        >
          {filteredProducts.slice(0, 9).map((product) => (
            <div key={product.id} data-prod-card className="flex h-full w-full">
              <ProductCard product={product} priority={false} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
