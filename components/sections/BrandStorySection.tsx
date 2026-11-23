"use client";

import Image from "next/image";
import { useRef } from "react";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";

/**
 * Sección — Nosotros ("Nuestra Misión") de Quavite.
 */
export function BrandStorySection() {
  const sectionRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;

      const mm = gsap.matchMedia();

      mm.add(
        {
          isDesktop: "(min-width: 1024px)",
          isMobileOrTablet: "(max-width: 1023px)",
        },
        (context) => {
          const { isDesktop } = context.conditions as {
            isDesktop: boolean;
            isMobileOrTablet: boolean;
          };
          const q = gsap.utils.selector(sectionRef);

          gsap.fromTo(
            q("[data-story-heading]"),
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
            q("[data-story-card]"),
            { opacity: 0, y: 30, scale: 0.98 },
            {
              opacity: 1,
              y: 0,
              scale: 1,
              duration: 0.9,
              stagger: 0.14,
              ease: EASE.out,
              scrollTrigger: {
                trigger: q("[data-story-gallery]")[0],
                start: "top 82%",
                once: true,
              },
            },
          );

          if (isDesktop) {
            q("[data-story-parallax]").forEach((el) => {
              gsap.fromTo(
                el,
                { yPercent: -4 },
                {
                  yPercent: 4,
                  ease: "none",
                  scrollTrigger: {
                    trigger: el,
                    start: "top bottom",
                    end: "bottom top",
                    scrub: true,
                  },
                },
              );
            });
          }
        },
      );

      return () => mm.revert();
    },
    { scope: sectionRef },
  );

  return (
    <section
      ref={sectionRef}
      id="about"
      aria-labelledby="brand-story-heading"
      className="relative overflow-hidden bg-bone py-16 text-ink sm:py-24 md:py-32"
    >
      <div className="container-x">
        <div className="grid grid-cols-1 items-end gap-5 border-b border-line pb-8 sm:gap-8 sm:pb-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="eyebrow text-sage-deep">05 · Nuestra Misión</p>
            <h2 id="brand-story-heading" className="display-l mt-2.5 text-ink sm:mt-4">
              <span className="block overflow-hidden pb-1">
                <span data-story-heading className="block">
                  Ingeniería de Precisión.
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-story-heading className="block">
                  Pensada Para Tu Hogar.
                </span>
              </span>
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="lede text-mute">
              Transformamos el agua del grifo en salud diaria con filtración molecular Aragon, acabados en cromo quirúrgico y cero desperdicio plástico.
            </p>
          </div>
        </div>

        <div data-story-gallery className="mt-8 grid grid-cols-1 gap-6 sm:mt-12 lg:grid-cols-12">
          <figure
            data-story-card
            className="relative h-auto overflow-hidden rounded-2xl border border-line bg-bone-2 lg:col-span-7"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden">
              <div data-story-parallax className="absolute -inset-y-6 inset-x-0">
                <Image
                  src="/images/imagenes/imagen2.jpeg?v=2"
                  alt="Centro de alistamiento, empaque y control de calidad de purificadores Quavite Geyser Euro"
                  fill
                  loading="lazy"
                  decoding="async"
                  sizes="(min-width: 1024px) 56vw, 100vw"
                  className="object-cover"
                />
              </div>
            </div>
            <figcaption className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-mute sm:px-6 sm:py-4">
              <span className="eyebrow text-ink">Control de Calidad Real</span>
              <span>Inspección individual antes de cada despacho</span>
            </figcaption>
          </figure>

          <div data-story-card className="flex h-auto flex-col justify-between gap-5 lg:col-span-5">
            <figure className="relative h-auto flex-1 overflow-hidden rounded-2xl border border-line bg-bone-2">
              <div className="relative aspect-[4/4] w-full overflow-hidden bg-char sm:aspect-[4/3]">
                <Image
                  src="/images/imagenes/iamgen3.jpeg?v=2"
                  alt=""
                  aria-hidden
                  fill
                  loading="lazy"
                  decoding="async"
                  sizes="(min-width: 1024px) 40vw, 100vw"
                  className="scale-110 object-cover object-center opacity-35 blur-xl"
                />
                <Image
                  src="/images/imagenes/iamgen3.jpeg?v=2"
                  alt="Especialista técnico de Quavite verificando el cuerpo cromado Geyser Euro y sus adaptadores"
                  fill
                  loading="lazy"
                  decoding="async"
                  sizes="(min-width: 1024px) 40vw, 100vw"
                  className="object-contain object-center"
                />
              </div>
              <figcaption className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-mute sm:px-6 sm:py-4">
                <span className="eyebrow text-ink">Respaldo Técnico</span>
                <span>Adaptadores universales incluidos</span>
              </figcaption>
            </figure>

            <div className="h-auto rounded-2xl border border-line bg-bone-2/70 p-5 sm:p-6">
              <p className="eyebrow text-sage-deep">Garantía y Respaldo</p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink/85">
                Aleación libre de BPA, cartucho Aragon con plata activa y envío rápido a toda Colombia con Pago Contra Entrega.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
