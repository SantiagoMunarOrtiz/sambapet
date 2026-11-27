"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { useSambaPetExperience } from "@/components/storefront/SambaPetExperienceProvider";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import { site } from "@/lib/utils/site";

/**
 * Sección Final — Llamado a la Acción de SAMBA PET.
 */
export function FinalCtaSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const { openDistributorForm } = useSambaPetExperience();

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
      className="relative overflow-hidden border-t border-line bg-[#F5EBDD] py-16 text-[#192B46] sm:py-20 md:py-28"
    >
      <div className="container-x">
        <div className="relative overflow-hidden rounded-2xl border border-line bg-[#192B46] text-[#FFF8F0] shadow-2xl sm:rounded-3xl">
          <div className="grid items-center lg:grid-cols-12">
            <div className="p-6 sm:p-12 lg:col-span-6 lg:p-16">
              <div data-cta-reveal className="inline-flex items-center gap-3">
                <span className="grid size-11 place-items-center overflow-hidden rounded-full bg-white p-1">
                  <Image
                    src={site.logo}
                    alt="Logo oficial Samba Pet"
                    width={40}
                    height={40}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                </span>
                <span className="eyebrow text-[#E2A856]">SAMBA PET COLOMBIA</span>
              </div>

              <h2 id="final-cta-heading" data-cta-reveal className="display-m mt-3.5 text-white sm:mt-5">
                Premia y alimenta a tu perro con calidad industrial hecha en Colombia.
              </h2>

              <p data-cta-reveal className="mt-2.5 max-w-md text-sm leading-relaxed text-[#FFF8F0]/80 sm:mt-3.5 sm:text-base">
                Alimento seco balanceado y galletas de hígado horneadas en empaque Doypack con cierre hermético. Compra desde una unidad para tu perro o inscríbete como distribuidor comercial.
              </p>

              <div data-cta-reveal className="mt-6 flex flex-col gap-2.5 sm:mt-8 md:flex-row md:flex-wrap">
                <Link href="/products" className="btn btn-primary arrow-link w-full md:w-auto">
                  Ver productos <ArrowRight />
                </Link>
                <button
                  type="button"
                  onClick={openDistributorForm}
                  className="btn btn-ghost-light w-full md:w-auto"
                >
                  Quiero ser distribuidor
                </button>
              </div>
            </div>

            <div className="relative h-full min-h-[280px] w-full sm:min-h-[340px] lg:col-span-6 lg:min-h-[440px]">
              <Image
                src="/images/products/IMG_7046.webp"
                alt="Empaque real SAMBA Pets Hígados de Cerdo Snack 100% Natural Libre de Carnaza"
                fill
                loading="lazy"
                decoding="async"
                sizes="(min-width: 1024px) 48vw, 100vw"
                className="object-cover object-center"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#192B46]/70 via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#192B46] lg:via-[#192B46]/20 lg:to-transparent"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default FinalCtaSection;
