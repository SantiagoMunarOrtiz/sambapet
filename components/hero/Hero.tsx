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
        className="container-x flex h-full flex-col items-center pt-[calc(var(--header-h)+clamp(1.5rem,6vh,4.5rem))] text-center will-change-transform"
      >
        <p data-hero-line className="eyebrow text-sand">
          Quavite · Ingeniería de Purificación Hidráulica
        </p>
        <h1 id="hero-title" className="display-xl mt-4 max-w-[15ch] text-bone">
          <span className="block overflow-hidden pb-1">
            <span data-hero-mask-line className="block will-change-transform">
              Pureza Molecular
            </span>
          </span>
          <span className="block overflow-hidden pb-1.5">
            <span data-hero-mask-line className="block will-change-transform">
              En Cada Gota.
            </span>
          </span>
        </h1>
        <p data-hero-line className="lede mt-5 max-w-[36rem] text-bone/80">
          Filtración multietapa con polímero Aragon, cuerpo en cromo quirúrgico y retención del 99.9% de cloro, metales pesados y microplásticos directamente en tu grifo.
        </p>
        <div data-hero-line className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link id="hero-cta-products" href="/products" className="btn btn-light arrow-link">
            Explorar Purificadores <ArrowRight />
          </Link>
          <Link
            id="hero-cta-process"
            href="/#manufacturing"
            className="btn btn-ghost-light bg-char/50 backdrop-blur-md"
          >
            Ver Ingeniería 3D
          </Link>
        </div>
      </div>
    </section>
  );
}
