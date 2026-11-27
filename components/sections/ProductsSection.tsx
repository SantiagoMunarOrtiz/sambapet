"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ProductCard } from "@/components/products/ProductCard";
import { useSambaPetExperience } from "@/components/storefront/SambaPetExperienceProvider";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import type { Collection, Product } from "@/lib/shopify/types";
import { sortProductsWaterFilterFirst } from "@/lib/utils";

/**
 * Sección 02 — Catálogo Confirmado de Alimentos para Perros · SAMBA PET:
 * 1. Alimento Seco Balanceado (Comida diaria completa)
 * 2. Snacks y Galletas Horneadas (Galletas de Hígado)
 */
export function ProductsSection({
  products,
}: {
  products: Product[];
  collections: Collection[];
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const { openFoodFinder } = useSambaPetExperience();
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      const cat = (p.category ?? p.productType ?? "").trim();
      if (cat) set.add(cat);
    }
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const prioritized = sortProductsWaterFilterFirst(products);
    if (selectedCategory === "ALL") return prioritized;
    return prioritized.filter(
      (p) => (p.category ?? p.productType) === selectedCategory,
    );
  }, [products, selectedCategory]);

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
      className="relative w-full max-w-full overflow-hidden bg-[#FFF8F0] py-14 text-[#192B46] sm:py-20 md:py-28"
    >
      <div className="container-x">
        <div className="flex flex-col items-start justify-between gap-5 border-b border-line pb-8 md:flex-row md:items-end md:pb-12">
          <div>
            <p className="eyebrow text-[#B94417]">01 · Catálogo Oficial Samba Pet</p>
            <h2 id="products-heading" className="display-l mt-2.5 text-[#192B46] sm:mt-3">
              <span className="block overflow-hidden pb-1">
                <span data-prod-heading className="block">
                  Productos Industriales
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-prod-heading className="block">
                  Para Tu Perro.
                </span>
              </span>
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#273447]">
              Elige la categoría, consulta qué medir en tu perro (en cm y kg) y selecciona presentación individual o caja mayorista con inventario en tiempo real.
            </p>
          </div>

          <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
            <button
              type="button"
              onClick={openFoodFinder}
              className="btn btn-primary w-full sm:w-auto"
            >
              🐾 Encuentra su alimento
            </button>
            <Link
              href="/products"
              className="btn btn-secondary arrow-link w-full sm:w-auto"
            >
              Ver productos <ArrowRight />
            </Link>
          </div>
        </div>

        {/* Selector Deslizable de Categorías Confirmadas de Samba Pet */}
        <div className="mt-6 flex flex-col justify-between gap-3 rounded-2xl border border-[#192B46]/15 bg-white p-3.5 shadow-2xs lg:flex-row lg:items-center">
          <div
            className="no-scrollbar -mx-1 flex w-full snap-x snap-mandatory items-center gap-2 overflow-x-auto px-1 pb-0.5 lg:w-auto lg:pb-0"
            role="tablist"
            aria-label="Filtrar por categoría de productos para perros"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === "ALL"}
              onClick={() => setSelectedCategory("ALL")}
              className={`shrink-0 snap-start rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                selectedCategory === "ALL"
                  ? "border-[#192B46] bg-[#192B46] text-white shadow-xs"
                  : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417] hover:text-[#B94417]"
              }`}
            >
              Todos los productos ({products.length})
            </button>
            {categories.map((cat) => {
              const count = products.filter((p) => (p.category ?? p.productType) === cat).length;
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 snap-start rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                    active
                      ? "border-[#192B46] bg-[#192B46] text-white shadow-xs"
                      : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417] hover:text-[#B94417]"
                  }`}
                >
                  🐾 {cat} ({count})
                </button>
              );
            })}
          </div>

          <p className="text-xs font-semibold text-[#192B46]">
            🚚 Envío gratis pagando en línea · Venta por unidad y por caja mayorista en toda Colombia.
          </p>
        </div>

        {/* Grid de Productos */}
        <div
          data-prod-grid
          className="mt-7 grid grid-cols-1 items-stretch gap-5 sm:mt-8 sm:grid-cols-2 sm:gap-6 lg:mt-10 lg:grid-cols-3 lg:gap-8"
        >
          {filteredProducts.slice(0, 24).map((product, idx) => (
            <div key={product.id} data-prod-card className="flex h-full w-full">
              <ProductCard product={product} priority={idx < 3} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
