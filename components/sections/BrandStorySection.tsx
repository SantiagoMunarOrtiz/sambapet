"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import { cn } from "@/lib/utils";

const INTRO_LIFESTYLE_SLIDES = [
  {
    id: "intro-home",
    badge: "01 · EN CASA CON TU PERRO",
    title: "SAMBA Pets en el Hogar · Hígados de Cerdo y Patas de Pollo",
    caption:
      "Empaque Doypack kraft con ventana frontal y cierre zipper junto a snacks 100 % naturales libres de carnaza.",
    src: "/images/intro-images/intro-imagen.webp",
    alt: "Empaque real SAMBA Pets Hígados de Cerdo Snack 100% Natural Libre de Carnaza sobre mesa de roble junto a patas de pollo deshidratadas y perro Golden Retriever descansando en casa",
  },
  {
    id: "intro-park",
    badge: "02 · EN EL PARQUE AL AIRE LIBRE",
    title: "Premio Natural de Alta Palatabilidad en Cada Paseo",
    caption:
      "Tiras de hígado deshidratado 100 % natural sin conservantes ni colorantes, aptas para perros de todas las razas.",
    src: "/images/intro-images/intro2-imagen.webp",
    alt: "Perro Golden Retriever en banca de parque al atardecer junto al empaque real SAMBA Pets Hígados de Cerdo y tiras de hígado deshidratado",
  },
] as const;

const PLANT_SLIDES = [
  {
    id: "slide-1-operator",
    badge: "PLANTA 01 · CONTROL DE CALIDAD",
    title: "Inspección Manual Bolsa por Bolsa en Planta",
    caption:
      "Nuestro equipo con dotación oficial SAMBA Pets verifica la textura, el peso neto de 100g y el sellado hermético de cada bolsa.",
    src: "/images/slide/slide-1.webp",
    alt: "Operaria en planta con delantal oficial SAMBA Pets inspeccionando bolsa de Hígados de Cerdo junto a bandeja de acero inoxidable",
  },
  {
    id: "slide-2-conveyor",
    badge: "PLANTA 02 · LÍNEA EN ACERO INOXIDABLE",
    title: "Línea Industrial y Banda de Empaque SAMBA Pets",
    caption:
      "Mesa y banda transportadora en acero inoxidable donde empacamos snacks 100 % naturales libres de carnaza.",
    src: "/images/slide/slide-2.webp",
    alt: "Bolsa Doypack SAMBA Pets Hígados de Cerdo y patas de pollo deshidratadas sobre mesa de acero inoxidable frente a línea de empaque industrial",
  },
] as const;

/**
 * Sección Editorial — Slide de Intro-Images (En Casa y en el Parque) + Slide de Planta (slide-1 y slide-2) · SAMBA PET.
 */
export function BrandStorySection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [introIdx, setIntroIdx] = useState(0);
  const [plantIdx, setPlantIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const activeIntro = INTRO_LIFESTYLE_SLIDES[introIdx] ?? INTRO_LIFESTYLE_SLIDES[0];
  const activePlant = PLANT_SLIDES[plantIdx] ?? PLANT_SLIDES[0];

  useEffect(() => {
    if (prefersReducedMotion() || paused) return;
    const timer = window.setInterval(() => {
      setIntroIdx((prev) => (prev + 1) % INTRO_LIFESTYLE_SLIDES.length);
      setPlantIdx((prev) => (prev + 1) % PLANT_SLIDES.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [paused]);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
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
    },
    { scope: sectionRef },
  );

  return (
    <section
      ref={sectionRef}
      id="about"
      aria-labelledby="brand-story-heading"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden border-t border-line bg-[#FFF8F0] py-16 text-[#192B46] sm:py-24 md:py-32"
    >
      <div className="container-x">
        <div className="grid grid-cols-1 items-end gap-5 border-b border-line pb-8 sm:gap-8 sm:pb-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="eyebrow text-[#B94417]">02 · De Nuestra Planta al Momento Favorito de tu Perro</p>
            <h2 id="brand-story-heading" className="display-l mt-2.5 text-[#192B46] sm:mt-4">
              <span className="block overflow-hidden pb-1">
                <span data-story-heading className="block">
                  Libre De Carnaza.
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-story-heading className="block">
                  100 % Natural En Cada Bolsa.
                </span>
              </span>
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="lede text-[#273447]">
              Cada bolsa de <strong>SAMBA Pets</strong> combina la inocuidad de nuestra planta en acero inoxidable con ingredientes reales que tu perro disfruta en casa o en el parque.
            </p>
          </div>
        </div>

        <div data-story-gallery className="mt-8 grid grid-cols-1 items-stretch gap-7 sm:mt-12 lg:grid-cols-12">
          {/* Columna Izquierda (7 cols): Slide Interactivo de intro-images (intro-imagen & intro2-imagen) */}
          <div
            data-story-card
            data-testid="intro-images-slide-card"
            className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[#192B46]/15 bg-white shadow-sm lg:col-span-7"
          >
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#192B46]">
              {INTRO_LIFESTYLE_SLIDES.map((slide, idx) => {
                const active = idx === introIdx;
                return (
                  <div
                    key={slide.id}
                    aria-hidden={!active}
                    className={cn(
                      "absolute inset-0 transition-opacity duration-700 ease-out",
                      active ? "z-[2] opacity-100" : "z-[1] opacity-0",
                    )}
                  >
                    <Image
                      src={slide.src}
                      alt={slide.alt}
                      fill
                      sizes="(min-width: 1024px) 58vw, 100vw"
                      className={cn(
                        "object-cover transition-transform duration-[5000ms] ease-out",
                        active ? "scale-[1.03]" : "scale-100",
                      )}
                    />
                  </div>
                );
              })}

              <div className="pointer-events-none absolute inset-0 z-[3] bg-gradient-to-t from-[#111E33]/85 via-transparent to-transparent" />

              {/* Controles Prev / Next sobre el Slide de intro-images */}
              <div className="absolute inset-x-4 bottom-4 z-[4] flex flex-wrap items-end justify-between gap-3 sm:inset-x-6 sm:bottom-5">
                <div className="max-w-lg text-white">
                  <span className="inline-block rounded-full bg-[#B94417] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                    {activeIntro.badge}
                  </span>
                  <h3 className="display-s mt-2 text-white">{activeIntro.title}</h3>
                  <p className="mt-1 text-xs text-[#FFF8F0]/90 sm:text-sm">
                    {activeIntro.caption}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Imagen intro anterior"
                    onClick={() =>
                      setIntroIdx(
                        (prev) =>
                          (prev - 1 + INTRO_LIFESTYLE_SLIDES.length) %
                          INTRO_LIFESTYLE_SLIDES.length,
                      )
                    }
                    className="grid size-9 place-items-center rounded-full border border-white/25 bg-[#111E33]/80 text-sm font-bold text-white backdrop-blur-md transition-colors hover:bg-[#B94417]"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    aria-label="Siguiente imagen intro"
                    onClick={() =>
                      setIntroIdx((prev) => (prev + 1) % INTRO_LIFESTYLE_SLIDES.length)
                    }
                    className="grid size-9 place-items-center rounded-full border border-white/25 bg-[#111E33]/80 text-sm font-bold text-white backdrop-blur-md transition-colors hover:bg-[#B94417]"
                  >
                    ›
                  </button>
                </div>
              </div>
            </div>

            {/* Selector inferior de las 2 imágenes de intro-images + 3 miniaturas macro reales */}
            <div className="space-y-4 p-5 sm:p-6">
              <div className="grid grid-cols-2 gap-3">
                {INTRO_LIFESTYLE_SLIDES.map((s, idx) => {
                  const active = idx === introIdx;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setIntroIdx(idx)}
                      className={cn(
                        "flex items-center gap-3 rounded-2xl border p-2.5 text-left transition-all",
                        active
                          ? "border-[#192B46] bg-[#192B46] text-white shadow-xs"
                          : "border-[#192B46]/15 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]",
                      )}
                    >
                      <div className="relative aspect-[16/10] w-16 shrink-0 overflow-hidden rounded-lg border border-white/20 bg-white">
                        <Image
                          src={s.src}
                          alt={s.title}
                          fill
                          sizes="64px"
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "block font-mono text-[10px] font-bold",
                            active ? "text-[#E2A856]" : "text-[#B94417]",
                          )}
                        >
                          {s.badge}
                        </span>
                        <span className="mt-0.5 line-clamp-1 block text-xs font-bold">
                          {s.title}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-3 border-t border-line pt-4">
                {[
                  {
                    src: "/images/products/IMG_7046.webp",
                    label: "Hígados de Cerdo",
                    sub: "Alta palatabilidad",
                  },
                  {
                    src: "/images/products/IMG_7057.webp",
                    label: "Patas de Pollo",
                    sub: "Colágeno natural",
                  },
                  {
                    src: "/images/products/IMG_7051.webp",
                    label: "Orejas de Cerdo",
                    sub: "Masticación limpia",
                  },
                ].map((macro) => (
                  <div
                    key={macro.label}
                    className="flex items-center gap-2.5 rounded-xl border border-line bg-[#FFF8F0]/70 p-2"
                  >
                    <div className="relative size-11 shrink-0 overflow-hidden rounded-lg border border-line bg-white">
                      <Image
                        src={macro.src}
                        alt={macro.label}
                        fill
                        sizes="44px"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#192B46]">
                        {macro.label}
                      </p>
                      <p className="truncate text-[10px] text-[#273447]">
                        {macro.sub}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Columna Derecha (5 cols): Slide Interactivo de Planta (public/images/slide/slide-1 & slide-2) */}
          <div
            data-story-card
            data-testid="plant-slides-card"
            className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[#192B46]/15 bg-white shadow-sm lg:col-span-5"
          >
            <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#192B46]">
              {PLANT_SLIDES.map((slide, idx) => {
                const active = idx === plantIdx;
                return (
                  <div
                    key={slide.id}
                    aria-hidden={!active}
                    className={cn(
                      "absolute inset-0 transition-opacity duration-700 ease-out",
                      active ? "z-[2] opacity-100" : "z-[1] opacity-0",
                    )}
                  >
                    <Image
                      src={slide.src}
                      alt={slide.alt}
                      fill
                      sizes="(min-width: 1024px) 40vw, 100vw"
                      className={cn(
                        "object-cover transition-transform duration-[5000ms] ease-out",
                        active ? "scale-[1.03]" : "scale-100",
                      )}
                    />
                  </div>
                );
              })}

              <div className="pointer-events-none absolute inset-0 z-[3] bg-gradient-to-t from-[#111E33]/90 via-[#111E33]/20 to-transparent" />

              <div className="absolute inset-x-4 bottom-4 z-[4] flex items-end justify-between gap-3 sm:inset-x-5 sm:bottom-5">
                <div className="text-white">
                  <span className="inline-block rounded-full bg-[#E2A856] px-3 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#192B46]">
                    {activePlant.badge}
                  </span>
                  <h3 className="display-s mt-1.5 text-white">{activePlant.title}</h3>
                  <p className="mt-1 text-xs text-[#FFF8F0]/90">
                    {activePlant.caption}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Slide de planta anterior"
                    onClick={() =>
                      setPlantIdx(
                        (prev) => (prev - 1 + PLANT_SLIDES.length) % PLANT_SLIDES.length,
                      )
                    }
                    className="grid size-8 place-items-center rounded-full border border-white/25 bg-[#111E33]/80 text-xs font-bold text-white backdrop-blur-md hover:bg-[#B94417]"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    aria-label="Siguiente slide de planta"
                    onClick={() =>
                      setPlantIdx((prev) => (prev + 1) % PLANT_SLIDES.length)
                    }
                    className="grid size-8 place-items-center rounded-full border border-white/25 bg-[#111E33]/80 text-xs font-bold text-white backdrop-blur-md hover:bg-[#B94417]"
                  >
                    ›
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-3 p-5">
              <div className="grid grid-cols-2 gap-2.5">
                {PLANT_SLIDES.map((s, idx) => {
                  const active = idx === plantIdx;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setPlantIdx(idx)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl border p-2 text-left transition-all",
                        active
                          ? "border-[#192B46] bg-[#192B46] text-white"
                          : "border-[#192B46]/15 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]",
                      )}
                    >
                      <div className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-white">
                        <Image
                          src={s.src}
                          alt={s.title}
                          fill
                          sizes="40px"
                          className="object-cover"
                        />
                      </div>
                      <span className="line-clamp-2 text-[11px] font-bold leading-tight">
                        {s.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              <Link
                href="/products"
                className="btn btn-primary arrow-link w-full text-xs"
              >
                Ver productos 100 % naturales <ArrowRight />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
