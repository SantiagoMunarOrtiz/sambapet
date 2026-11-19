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
      className="relative bg-bone py-16 text-ink sm:py-24 md:py-32"
    >
      <div className="container-x">
        <div className="flex flex-col items-start justify-between gap-6 border-b border-line pb-10 sm:pb-12 lg:flex-row lg:items-end">
          <div>
            <p className="eyebrow text-sage-deep">02 · Sistemas y Cartuchos</p>
            <h2 id="products-heading" className="display-l mt-3 text-ink sm:mt-4">
              <span className="block overflow-hidden pb-1">
                <span data-prod-heading className="block">
                  Sistemas de Purificación
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-prod-heading className="block">
                  Y Recambios Certificados.
                </span>
              </span>
            </h2>
          </div>

          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
            <div className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1">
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
            <Link href="/products" className="btn btn-primary arrow-link w-full sm:ml-1 sm:w-auto">
              Ver Todos los Productos <ArrowRight />
            </Link>
          </div>
        </div>

        {/* Banner de Confianza: Compra Contra Entrega en Toda Colombia */}
        <div className="mt-8 rounded-3xl border border-sage/35 bg-bone-2/90 p-6 shadow-sm sm:mt-10 sm:p-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-600/15 px-3.5 py-1 text-xs font-bold text-emerald-800">
                <span>📦 PAGO CONTRA ENTREGA ACTIVO EN TODA COLOMBIA</span>
              </div>
              <h3 className="display-s mt-3 text-ink">
                Pide Hoy Sin Pagar por Adelantado — Pagas Solo Cuando Recibas tu Quavite en Casa.
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-mute sm:text-sm">
                Sabemos que la confianza es lo primero. Por eso puedes ordenar tu purificador o kit de cartuchos Aragon hoy mismo y cancelar el valor exacto al mensajero de la transportadora (Coordinadora, Envia, Servientrega o Inter Rapidísimo) cuando tengas el paquete en tus manos.
              </p>
            </div>

            <div className="grid shrink-0 gap-3 sm:grid-cols-3 lg:w-[460px]">
              <div className="rounded-2xl border border-line bg-bone p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-sage-deep">
                  01 · Pide en 1 Minuto
                </span>
                <p className="mt-1 text-xs font-semibold text-ink">
                  Elige Contra Entrega
                </p>
                <p className="mt-0.5 text-[11px] text-mute">
                  Sin tarjetas ni anticipos obligatorios en el checkout.
                </p>
              </div>
              <div className="rounded-2xl border border-line bg-bone p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-sage-deep">
                  02 · Envío con Guía
                </span>
                <p className="mt-1 text-xs font-semibold text-ink">
                  Despacho Inmediato
                </p>
                <p className="mt-0.5 text-[11px] text-mute">
                  Recibes tu código y link de rastreo oficial al instante.
                </p>
              </div>
              <div className="rounded-2xl border border-line bg-bone p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  03 · Cero Riesgo
                </span>
                <p className="mt-1 text-xs font-semibold text-ink">
                  Pagas en tu Puerta
                </p>
                <p className="mt-0.5 text-[11px] text-mute">
                  Cancela al recibir tu pedido verificado en casa u oficina.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div
          data-prod-grid
          className="mt-10 grid gap-8 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3"
        >
          {products.slice(0, 6).map((product, index) => (
            <div key={product.id} data-prod-card>
              <ProductCard product={product} priority={index < 3} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
