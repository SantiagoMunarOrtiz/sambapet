"use client";

import Link from "next/link";
import { useRef } from "react";
import { ProductCard } from "@/components/products/ProductCard";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import type { Collection, Product } from "@/lib/shopify/types";

/**
 * Sección 04 — Línea de Productos Destacados.
 */
export function ProductsSection({
  products,
  collections,
}: {
  products: Product[];
  collections: Collection[];
}) {
  const sectionRef = useRef<HTMLElement>(null);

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
            <p className="eyebrow text-sage-deep">02 · Purificadores y Cartuchos</p>
            <h2 id="products-heading" className="display-l mt-2.5 text-ink sm:mt-3">
              <span className="block overflow-hidden pb-1">
                <span data-prod-heading className="block">
                  Agua Pura en Casa.
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-prod-heading className="block">
                  Sin Botellones Plásticos.
                </span>
              </span>
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-mute">
              Elige tu purificador de grifo o kit de recambio Aragon. Envío rápido a toda Colombia.
            </p>
          </div>

          <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row md:flex-wrap md:items-center">
            <div className="no-scrollbar flex w-full items-center gap-2 overflow-x-auto py-1 md:w-auto">
              {collections.map((col) => (
                <Link
                  key={col.id}
                  href={`/collections/${col.handle}`}
                  className="shrink-0 rounded-full border border-line bg-bone-2/70 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink hover:bg-bone-2"
                >
                  {col.title}
                </Link>
              ))}
            </div>
            <Link href="/products" className="btn btn-primary arrow-link w-full md:w-auto">
              Ver Catálogo Completo <ArrowRight />
            </Link>
          </div>
        </div>

        {/* Banner de Confianza: Compra Contra Entrega en Toda Colombia (1 columna en móvil < 768px) */}
        <div className="mt-7 h-auto w-full rounded-2xl border border-sage/35 bg-bone-2/90 p-5 shadow-sm md:mt-10 md:rounded-3xl md:p-8">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-600/15 px-3 py-1 text-[11px] font-bold text-emerald-800">
                <span>📦 PAGO CONTRA ENTREGA EN TODA COLOMBIA</span>
              </div>
              <h3 className="display-s mt-2.5 text-ink">
                Pide Hoy Sin Anticipos — Pagas Solo al Recibir en Casa.
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-mute sm:text-sm">
                Ordena en 1 minuto y paga en efectivo o Nequi al mensajero de Coordinadora, Envia o Servientrega cuando recibas tu pedido.
              </p>
            </div>

            <div className="grid w-full grid-cols-1 gap-2.5 md:grid-cols-3 lg:w-[460px] lg:shrink-0">
              <div className="h-auto rounded-xl border border-line bg-bone p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-sage-deep">
                  01 · Sin Tarjetas
                </span>
                <p className="mt-0.5 text-xs font-semibold text-ink">
                  Elige Contra Entrega
                </p>
              </div>
              <div className="h-auto rounded-xl border border-line bg-bone p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-sage-deep">
                  02 · Envío 24–48h
                </span>
                <p className="mt-0.5 text-xs font-semibold text-ink">
                  Guía de Rastreo Real
                </p>
              </div>
              <div className="h-auto rounded-xl border border-line bg-bone p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  03 · Cero Riesgo
                </span>
                <p className="mt-0.5 text-xs font-semibold text-ink">
                  Pagas en tu Puerta
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Grid de Productos: 1 sola columna en móvil (<768px), 2 en tablet, 3 en escritorio */}
        <div
          data-prod-grid
          className="mt-8 grid grid-cols-1 gap-6 md:mt-12 md:grid-cols-2 md:gap-8 lg:grid-cols-3"
        >
          {products.slice(0, 6).map((product, index) => (
            <div key={product.id} data-prod-card className="h-auto w-full">
              <ProductCard product={product} priority={index < 3} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
