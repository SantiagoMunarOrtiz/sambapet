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
        <div className="grid items-end gap-6 border-b border-line pb-10 sm:gap-8 sm:pb-14 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="eyebrow text-sage-deep">05 · Nuestra Misión</p>
            <h2 id="brand-story-heading" className="display-l mt-3 text-ink sm:mt-4">
              <span className="block overflow-hidden pb-1">
                <span data-story-heading className="block">
                  Ingeniería de Precisión.
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-story-heading className="block">
                  Pensada Para Tu Bienestar.
                </span>
              </span>
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="lede text-mute">
              Quavite nació para transformar el agua del grifo en una fuente inagotable de salud — combinando diseño industrial en cromo y titanio con tecnología de purificación molecular Aragon sin desperdicio plástico.
            </p>
          </div>
        </div>

        <div data-story-gallery className="mt-10 grid gap-6 sm:mt-14 lg:grid-cols-12">
          <figure
            data-story-card
            className="relative overflow-hidden rounded-2xl border border-line bg-bone-2 lg:col-span-7"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden">
              <div data-story-parallax className="absolute -inset-y-6 inset-x-0">
                <Image
                  src="/images/imagenes/imagen2.jpeg?v=2"
                  alt="Centro de alistamiento, empaque y control de calidad de purificadores Quavite Geyser Euro"
                  fill
                  sizes="(min-width: 1024px) 56vw, 100vw"
                  className="object-cover"
                />
              </div>
            </div>
            <figcaption className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-xs text-mute sm:px-6 sm:py-4">
              <span className="eyebrow text-ink">Centro de Calidad y Alistamiento</span>
              <span>Inspección individual de cada unidad Geyser Euro antes del envío</span>
            </figcaption>
          </figure>

          <div data-story-card className="flex flex-col justify-between gap-6 lg:col-span-5">
            <figure className="relative flex-1 overflow-hidden rounded-2xl border border-line bg-bone-2">
              <div className="relative aspect-[16/11] w-full overflow-hidden">
                <div data-story-parallax className="absolute -inset-y-5 inset-x-0">
                  <Image
                    src="/images/imagenes/iamgen3.jpeg?v=2"
                    alt="Especialista técnico de Quavite verificando el cuerpo cromado Geyser Euro y sus adaptadores"
                    fill
                    sizes="(min-width: 1024px) 40vw, 100vw"
                    className="object-cover object-center"
                  />
                </div>
              </div>
              <figcaption className="flex items-center justify-between gap-4 px-5 py-3.5 text-xs text-mute sm:px-6 sm:py-4">
                <span className="eyebrow text-ink">Respaldo Técnico Real</span>
                <span>Acabado espejo y adaptadores universales incluidos</span>
              </figcaption>
            </figure>

            <div className="rounded-2xl border border-line bg-bone-2/70 p-5 sm:p-6">
              <p className="eyebrow text-sage-deep">Nuestro Compromiso</p>
              <p className="mt-2 text-sm leading-relaxed text-ink/85 sm:text-base">
                Porque cuidamos cada detalle — desde la aleación cromada libre de BPA hasta el cartucho microporoso Aragon con plata activa y despacho nacional directo — cada sistema Quavite garantiza años de pureza confiable en tu hogar.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
