"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import { site } from "@/lib/utils/site";

/**
 * Sección 08 — Llamado a la Acción Final de Quavite.
 */
export function FinalCtaSection() {
  const sectionRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const q = gsap.utils.selector(sectionRef);

      gsap.fromTo(
        q("[data-cta-reveal]"),
        { opacity: 0, y: 26 },
        {
          opacity: 1,
          y: 0,
          duration: 0.9,
          stagger: 0.1,
          ease: EASE.out,
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top 80%",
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
      aria-labelledby="final-cta-heading"
      className="relative overflow-hidden border-t border-line bg-bone-2 py-16 text-ink sm:py-20 md:py-28"
    >
      <div className="container-x">
        <div className="relative overflow-hidden rounded-2xl border border-line bg-char text-bone shadow-2xl sm:rounded-3xl">
          <div className="grid items-center lg:grid-cols-12">
            <div className="p-6 sm:p-12 lg:col-span-6 lg:p-16">
              <div data-cta-reveal className="inline-flex items-center gap-3">
                <Image
                  src={site.logo}
                  alt=""
                  width={40}
                  height={40}
                  loading="lazy"
                  decoding="async"
                  className="size-10"
                />
                <span className="eyebrow text-sand">VIDECOL</span>
              </div>

              <h2 id="final-cta-heading" data-cta-reveal className="display-m mt-3.5 text-bone sm:mt-5">
                ¿Cuánto gastaste en botellones este mes? Llena la jarra en tu llave con Geyser Euro.
              </h2>

              <p data-cta-reveal className="mt-2.5 max-w-md text-sm leading-relaxed text-bone/75 sm:mt-3.5 sm:text-base">
                Sirve para todo tipo de filtro y grifo de cocina (incluye adaptadores universales M22 × 1 y M24 × 1). Hasta 3.000 litros a 0,5 L/min y reducción de cloro documentada (99 % a 150 L · 95 % a 1.000 L · 95 % a 3.000 L).
              </p>

              <div data-cta-reveal className="mt-6 flex flex-col gap-2.5 sm:mt-8 md:flex-row md:flex-wrap">
                <Link href="/products/quavite-chrome-pro" className="btn btn-light arrow-link w-full md:w-auto">
                  Comprar el filtro por $303.999 COP <ArrowRight />
                </Link>
                <Link href="/products/quavite-chrome-pro#compatibilidad-grifo" className="btn btn-ghost-light w-full md:w-auto">
                  ¿Le sirve a mi grifo?
                </Link>
              </div>
            </div>

            <div className="relative h-full min-h-[260px] w-full sm:min-h-[320px] lg:col-span-6 lg:min-h-[420px]">
              <Image
                src="/images/sequence-poster.webp"
                alt="Purificador de agua VIDECOL instalado en grifo de cocina con acabado espejo"
                fill
                loading="lazy"
                decoding="async"
                sizes="(min-width: 1024px) 48vw, 100vw"
                className="object-cover"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-char/65 via-transparent to-transparent lg:bg-gradient-to-r lg:from-char lg:via-char/20 lg:to-transparent"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default FinalCtaSection;

