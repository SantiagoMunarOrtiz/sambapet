"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";

export function Hero() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;

      const mm = gsap.matchMedia();

      mm.add(
        {
          isDesktop: "(min-width: 1024px)",
          isTablet: "(min-width: 768px) and (max-width: 1023px)",
          isMobile: "(max-width: 767px)",
        },
        (context) => {
          const { isMobile } = context.conditions as {
            isDesktop: boolean;
            isTablet: boolean;
            isMobile: boolean;
          };
          const q = gsap.utils.selector(root);

          const tl = gsap.timeline({ defaults: { ease: EASE.expo } });
          tl.fromTo(
            q("[data-hero-media]"),
            { scale: 1.06 },
            { scale: 1, duration: 1.8, ease: EASE.soft },
            0,
          )
            .fromTo(
              q("[data-hero-mask-line]"),
              { yPercent: 110, opacity: 0 },
              { yPercent: 0, opacity: 1, duration: 1.0, stagger: 0.1 },
              0.1,
            )
            .fromTo(
              q("[data-hero-line]"),
              { opacity: 0, y: 22 },
              { opacity: 1, y: 0, duration: 0.9, ease: EASE.out, stagger: 0.08 },
              0.28,
            );

          gsap.to(q("[data-hero-parallax]"), {
            yPercent: isMobile ? 4 : 9,
            scale: isMobile ? 0.985 : 0.955,
            ease: "none",
            scrollTrigger: {
              trigger: root.current,
              start: "top top",
              end: "bottom top",
              scrub: true,
            },
          });

          gsap.to(q("[data-hero-content]"), {
            y: isMobile ? -40 : -76,
            opacity: 0,
            ease: "none",
            scrollTrigger: {
              trigger: root.current,
              start: "top top",
              end: "62% top",
              scrub: true,
            },
          });
        },
      );

      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section
      ref={root}
      aria-labelledby="hero-title"
      className="relative isolate h-[100svh] min-h-[600px] overflow-hidden bg-char text-bone"
    >
      <div data-hero-parallax className="absolute inset-0 -z-10 origin-bottom will-change-transform">
        <div data-hero-media className="absolute inset-0">
          <Image
            src="/images/hero.webp"
            alt="Purificador de grifo Quavite Chrome Pro en acabado cromo quirúrgico de alta precisión"
            fill
            priority
            fetchPriority="high"
            quality={85}
            sizes="100vw"
            className="object-cover object-center"
          />
        </div>
      </div>

      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(8_13_19/0.92)_0%,rgb(8_13_19/0.55)_65%,transparent_100%)]"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 -z-10 h-44 bg-gradient-to-t from-char/90 via-char/35 to-transparent"
      />

      <div
        data-hero-content
        className="container-x flex h-full flex-col items-center pt-[calc(var(--header-h)+clamp(1.25rem,5vh,4rem))] text-center will-change-transform"
      >
        <p data-hero-line className="eyebrow text-sand">
          Purificación Europea · Pago Contra Entrega
        </p>
        <h1 id="hero-title" className="display-xl mt-3 max-w-[14ch] text-bone">
          <span className="block overflow-hidden pb-1">
            <span data-hero-mask-line className="block will-change-transform">
              Agua Pura al Instante
            </span>
          </span>
          <span className="block overflow-hidden pb-1.5">
            <span data-hero-mask-line className="block will-change-transform">
              Directo de tu Grifo.
            </span>
          </span>
        </h1>
        <p data-hero-line className="lede mt-4 max-w-[32rem] text-bone/85">
          Elimina el 99.9% de cloro, metales pesados y microplásticos. Instala en 3 minutos y olvídate de los botellones.
        </p>
        <div data-hero-line className="mt-6 flex w-full flex-col gap-3 md:w-auto md:flex-row">
          <Link id="hero-cta-products" href="/products" className="btn btn-light arrow-link w-full md:w-auto">
            Comprar Purificador Ahora <ArrowRight />
          </Link>
          <Link
            id="hero-cta-process"
            href="/#manufacturing"
            className="btn btn-ghost-light w-full bg-char/55 backdrop-blur-md md:w-auto"
          >
            Ver Cómo Funciona
          </Link>
        </div>
      </div>
    </section>
  );
}
