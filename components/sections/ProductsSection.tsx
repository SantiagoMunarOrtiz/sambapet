"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProductCard } from "@/components/products/ProductCard";
import { ArrowRight, CheckIcon } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import type { Collection, Product } from "@/lib/shopify/types";
import { sortProductsWaterFilterFirst } from "@/lib/utils";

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
  const [couponInput, setCouponInput] = useState("VIDECOL5");
  const [couponApplied, setCouponApplied] = useState(false);
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);

  useEffect(() => {
    const syncCoupon = () => {
      try {
        const saved = window.sessionStorage.getItem("videcol_active_coupon_v1");
        if (saved === null) {
          window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
          setCouponApplied(true);
          setCouponInput("VIDECOL5");
        } else {
          const isVidecol5 = saved.trim().toUpperCase() === "VIDECOL5";
          setCouponApplied(isVidecol5);
          if (isVidecol5) {
            setCouponInput("VIDECOL5");
          }
        }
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

  const handleApplyHomepageCoupon = (codeToApply?: string) => {
    const clean = (codeToApply ?? couponInput).trim().toUpperCase();
    if (clean === "VIDECOL5") {
      try {
        window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
        window.dispatchEvent(new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }));
      } catch {
        // Ignore storage error
      }
      setCouponInput("VIDECOL5");
      setCouponApplied(true);
      setCouponFeedback(
        "¡Bono VIDECOL5 activado! El Purificador queda en $303.999 COP (-$16.000) y el Cartucho en $42.749 COP (-$2.250).",
      );
      setSelectedLine("WATER_FILTERS");
    } else {
      setCouponFeedback(
        "Usa el código oficial VIDECOL5 para aplicar tu 5% de descuento en el filtro y el cartucho individual.",
      );
    }
  };

  const filteredProducts = useMemo(() => {
    const prioritized = sortProductsWaterFilterFirst(products);
    if (selectedLine === "ALL") return prioritized;
    return prioritized.filter(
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

          <div className="flex w-full sm:w-auto">
            <Link
              href="/products"
              className="btn arrow-link w-full bg-[#047857] text-white hover:bg-[#065f46] sm:w-auto"
            >
              Ver Catálogo Completo <ArrowRight />
            </Link>
          </div>
        </div>

        {/* Banner Interactivo de Bono de Descuento (Solo visible para la línea de Filtros de Agua) */}
        {selectedLine !== "ECOLOGICAL_PRODUCTS" && (
        <div className="mt-6 rounded-2xl border-2 border-[#047857] bg-gradient-to-r from-[#ECFDF5] via-white to-[#ECFDF5] p-4 shadow-sm sm:p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#047857] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                  🎟️ Bono Exclusivo en Filtro de Agua
                </span>
                <span className="rounded-lg border border-dashed border-[#047857] bg-white px-2.5 py-0.5 font-mono text-xs font-black text-[#047857]">
                  VIDECOL5
                </span>
              </div>
              <p className="text-sm font-bold text-ink sm:text-base">
                {couponApplied
                  ? "✓ Bono VIDECOL5 activo en tu Filtro Purificador: queda en $303.999 COP (ahorras -$16.000 COP)"
                  : "Aplica el bono VIDECOL5 aquí y lleva el Purificador Geyser Euro a $303.999 COP (Precio sin bono $319.999)"}
              </p>
              <p className="text-xs text-mute">
                5% de descuento directo exclusivo para el Purificador de Grifo Individual (FIL-001-IND) + Envío GRATIS pagando en línea.
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="Código: VIDECOL5"
                  aria-label="Ingresa el código de bono de descuento"
                  className="h-11 w-full rounded-xl border border-[#047857]/40 bg-white px-3.5 font-mono text-sm font-bold uppercase text-ink focus:border-[#047857] focus:outline-none sm:w-40"
                />
                <button
                  type="button"
                  onClick={() => handleApplyHomepageCoupon()}
                  className="btn h-11 shrink-0 bg-[#047857] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-[#065F46]"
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
              {couponApplied && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      window.sessionStorage.removeItem("videcol_active_coupon_v1");
                      window.dispatchEvent(new CustomEvent("videcol-coupon-change", { detail: "" }));
                    } catch {
                      // Ignore storage error
                    }
                    setCouponApplied(false);
                    setCouponFeedback(null);
                  }}
                  className="text-xs font-semibold text-mute underline hover:text-ink"
                >
                  Quitar bono
                </button>
              )}
            </div>
          </div>
          {couponFeedback && (
            <p className="mt-2.5 border-t border-[#047857]/15 pt-2 text-xs font-bold text-[#047857]">
              {couponFeedback}
            </p>
          )}
        </div>
        )}

        {/* Selector Deslizable de Línea de Negocio (Optimizado para Mobile, Tablet y Desktop) */}
        <div className="mt-6 flex flex-col justify-between gap-3 rounded-2xl border border-[#047857]/20 bg-white p-3.5 shadow-2xs lg:flex-row lg:items-center">
          <div
            className="no-scrollbar -mx-1 flex w-full snap-x snap-mandatory items-center gap-2 overflow-x-auto px-1 pb-0.5 lg:w-auto lg:pb-0"
            role="tablist"
            aria-label="Filtrar por línea de negocio"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedLine === "ALL"}
              onClick={() => setSelectedLine("ALL")}
              className={`shrink-0 snap-start rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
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
              className={`shrink-0 snap-start rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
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
              className={`shrink-0 snap-start rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                selectedLine === "ECOLOGICAL_PRODUCTS"
                  ? "border-[#047857] bg-[#047857] text-white shadow-xs"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
              }`}
            >
              🌱 Desechables ecológicos ({ecoCount})
            </button>
          </div>

          <p className="text-xs font-medium text-[#047857]">
            🚚 Envío gratis pagando en línea · Pago Contra Entrega en toda Colombia.
          </p>
        </div>

        {/* Grid de Productos: 1 columna en móvil (<640px), 2 en tablet (640px-1023px), 3 en escritorio (>=1024px) */}
        <div
          data-prod-grid
          className="mt-7 grid grid-cols-1 items-stretch gap-5 sm:mt-8 sm:grid-cols-2 sm:gap-6 lg:mt-10 lg:grid-cols-3 lg:gap-8"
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
