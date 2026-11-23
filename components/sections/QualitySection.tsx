"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, CheckIcon, VerifiedBadgeIcon } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import { cn } from "@/lib/utils";

const QUALITY_SLIDES = [
  {
    id: "slide-01",
    code: "01 / 03",
    badge: "Planta & Alistamiento",
    shortLabel: "Control",
    src: "/images/imagenes/imagen2.jpeg?v=2",
    alt: "Mesa de control de calidad, inspección de carcasas cromadas Geyser Euro, válvulas desviadoras y empaque oficial Quavite",
    title: "Inspección Individual Pieza por Pieza",
    subtitle:
      "Cada cuerpo cromado, válvula desviadora y kit de adaptadores se verifica antes del sellado.",
    metric: "100% Verificado",
  },
  {
    id: "slide-02",
    code: "02 / 03",
    badge: "Inspección Hidráulica",
    shortLabel: "Precisión",
    src: "/images/imagenes/iamgen3.jpeg?v=2",
    alt: "Técnico especialista de Quavite con guantes blancos verificando el acabado espejo del filtro Geyser Euro y sus acoples metálicos",
    title: "Acabado Espejo y Sellos Herméticos",
    subtitle:
      "Aleación quirúrgica y roscas universales probadas para garantizar cero fugas en tu grifo.",
    metric: "Hasta 7 Atm",
  },
  {
    id: "slide-03",
    code: "03 / 03",
    badge: "Logística Directa",
    shortLabel: "Despacho",
    src: "/images/imagenes/imagen1.jpeg?v=2",
    alt: "Operación logística y cargue de cajas originales Geyser Water Filters para despacho directo en Colombia",
    title: "Stock Real y Despacho en 24–48h",
    subtitle:
      "Envío directo desde nuestras bodegas en Colombia con Pago Contra Entrega disponible.",
    metric: "Envío 24–48h",
  },
] as const;

const QUALITY_PILLARS = [
  {
    code: "Q—01",
    title: "Aleación Quirúrgica Libre de BPA",
    description:
      "Cuerpo cromado de grado alimenticio que no libera microplásticos ni altera el sabor del agua.",
  },
  {
    code: "Q—02",
    title: "Plata Activa (Ag+) Anti-Bacterias",
    description:
      "Polímero Aragon con iones de plata que bloquean bacterias y evitan que regresen al flujo.",
  },
  {
    code: "Q—03",
    title: "Resistente hasta 7 Atmósferas",
    description:
      "Válvula metálica y sellos O-ring probados contra sobrepresión para cero goteos.",
  },
  {
    code: "Q—04",
    title: "1 Cartucho = 150 Botellones",
    description:
      "Purifica 3.000 litros de agua cristalina y ahorra hasta 6.000 botellas plásticas.",
  },
];

export function QualitySection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const nextSlide = useCallback(() => {
    setActiveSlide((prev) => (prev + 1) % QUALITY_SLIDES.length);
  }, []);

  const prevSlide = useCallback(() => {
    setActiveSlide((prev) => (prev - 1 + QUALITY_SLIDES.length) % QUALITY_SLIDES.length);
  }, []);

  useEffect(() => {
    if (isPaused || prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % QUALITY_SLIDES.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [isPaused]);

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
            q("[data-qual-heading]"),
            { yPercent: 105, opacity: 0 },
            {
              yPercent: 0,
              opacity: 1,
              duration: 0.9,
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
            q("[data-qual-pillar]"),
            { opacity: 0, x: isDesktop ? -24 : 0, y: isDesktop ? 0 : 18 },
            {
              opacity: 1,
              x: 0,
              y: 0,
              duration: 0.75,
              stagger: 0.1,
              ease: EASE.out,
              scrollTrigger: {
                trigger: q("[data-qual-list]")[0],
                start: "top 82%",
                once: true,
              },
            },
          );

          if (isDesktop) {
            q("[data-qual-parallax]").forEach((el) => {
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
      id="quality"
      aria-labelledby="quality-heading"
      className="relative overflow-hidden border-t border-line bg-bone-2 py-16 text-ink sm:py-24 md:py-32"
    >
      <div className="container-x">
        <div className="grid items-start gap-10 sm:gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="space-y-5 sm:space-y-6 lg:col-span-6">
            <p className="eyebrow text-sage-deep">03 · Estándares y Certificación</p>
            <h2 id="quality-heading" className="display-l text-ink">
              <span className="block overflow-hidden pb-1">
                <span data-qual-heading className="block">
                  Pureza Que Se Siente
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-qual-heading className="block">
                  En Cada Vaso.
                </span>
              </span>
            </h2>
            <p className="lede text-mute">
              La ingeniería distribuida por VIDECOL une aleaciones de grado quirúrgico, polímeros de intercambio iónico patentados Geyser Aragon y sellos hidrostáticos de alta precisión.
            </p>

            {/* Slider / Carrusel Editorial de Operación, Control de Calidad y Logística Real (Optimizado Mobile, Tablet y Desktop) */}
            <div
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onTouchStart={(e) => {
                setIsPaused(true);
                touchStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (touchStartXRef.current !== null) {
                  const deltaX =
                    (e.changedTouches[0]?.clientX ?? touchStartXRef.current) -
                    touchStartXRef.current;
                  touchStartXRef.current = null;
                  if (Math.abs(deltaX) >= 36) {
                    if (deltaX < 0) nextSlide();
                    else prevSlide();
                  }
                }
                setIsPaused(false);
              }}
              className="group relative overflow-hidden rounded-3xl border border-line bg-char text-bone shadow-[0_24px_60px_-15px_rgba(8,13,19,0.22)]"
            >
              {/* Barra de pestañas / progreso superior */}
              <div className="grid grid-cols-3 gap-1.5 border-b border-white/10 bg-char-2/95 px-3 py-2.5 sm:gap-2 sm:px-5 sm:py-3">
                {QUALITY_SLIDES.map((slide, idx) => {
                  const isActive = idx === activeSlide;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      className={cn(
                        "flex flex-col gap-1.5 rounded-xl px-2 py-1.5 text-left transition-colors sm:px-2.5",
                        isActive ? "bg-white/10" : "hover:bg-white/5",
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-semibold tracking-wider text-sand">
                          0{idx + 1}
                        </span>
                        <span
                          className={cn(
                            "truncate text-[11px] font-semibold",
                            isActive ? "text-bone" : "text-bone/55",
                          )}
                        >
                          {slide.shortLabel}
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-white/15">
                        <span
                          className={cn(
                            "block h-full w-full origin-left rounded-full bg-sand transition-transform duration-500 will-change-transform",
                            isActive ? "scale-x-100" : "scale-x-0",
                          )}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Visor Principal de Imagen con Pista Deslizante Fluida */}
              <div className="relative aspect-[4/5] w-full overflow-hidden bg-char sm:aspect-[4/3]">
                <div
                  style={{
                    transform: `translate3d(-${activeSlide * 100}%, 0, 0)`,
                  }}
                  className="flex h-full w-full transition-transform duration-500 ease-[var(--ease-out-expo)] will-change-transform"
                >
                  {QUALITY_SLIDES.map((slide, idx) => (
                    <div
                      key={slide.id}
                      className="relative h-full w-full shrink-0 overflow-hidden bg-char"
                    >
                      {/* Fondo ambiental desenfocado para llenar bordes sin recortar la foto vertical */}
                      <Image
                        src={slide.src}
                        alt=""
                        aria-hidden
                        fill
                        loading="lazy"
                        decoding="async"
                        sizes="(min-width: 1024px) 48vw, 96vw"
                        className="scale-110 object-cover object-center opacity-35 blur-xl"
                      />
                      <Image
                        src={slide.src}
                        alt={slide.alt}
                        fill
                        loading="lazy"
                        decoding="async"
                        sizes="(min-width: 1024px) 48vw, 96vw"
                        className={
                          idx === 1
                            ? "object-contain object-center"
                            : "object-cover object-center"
                        }
                      />
                      <div
                        aria-hidden
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-char/75 via-transparent to-char/35"
                      />
                    </div>
                  ))}
                </div>

                {/* Badges Superiores sobre el Slider */}
                <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 p-3 sm:p-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-char/80 px-2.5 py-1 text-[10px] font-semibold text-bone backdrop-blur-md sm:px-3 sm:text-[11px]">
                    <VerifiedBadgeIcon size={13} className="text-sand" />
                    <span>{QUALITY_SLIDES[activeSlide].badge}</span>
                  </span>
                  <span className="rounded-full border border-sand/35 bg-char/80 px-2.5 py-1 font-mono text-[10px] font-semibold text-sand backdrop-blur-md sm:px-3 sm:text-[11px]">
                    {QUALITY_SLIDES[activeSlide].metric}
                  </span>
                </div>

                {/* Controles Laterales Prev / Next */}
                <div className="pointer-events-none absolute inset-x-2.5 top-1/2 z-20 flex -translate-y-1/2 items-center justify-between sm:inset-x-3">
                  <button
                    type="button"
                    onClick={prevSlide}
                    aria-label="Imagen anterior"
                    className="pointer-events-auto grid size-9 place-items-center rounded-full border border-white/25 bg-char/80 text-bone shadow-lg backdrop-blur-md transition-all hover:scale-105 hover:border-white hover:bg-char sm:size-11"
                  >
                    <ArrowRight size={15} className="rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={nextSlide}
                    aria-label="Siguiente imagen"
                    className="pointer-events-auto grid size-9 place-items-center rounded-full border border-white/25 bg-char/80 text-bone shadow-lg backdrop-blur-md transition-all hover:scale-105 hover:border-white hover:bg-char sm:size-11"
                  >
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>

              {/* Pie de Información de la Diapositiva Activa (Separado de la foto para 100% legibilidad en Mobile, Tablet y Desktop) */}
              <div className="border-t border-white/10 bg-char-2/95 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-[11px] uppercase tracking-widest text-sand">
                    {QUALITY_SLIDES[activeSlide].code} · Operación Real VIDECOL
                  </p>
                  <div className="flex items-center gap-1.5">
                    {QUALITY_SLIDES.map((s, idx) => (
                      <button
                        key={`q-dot-${s.id}`}
                        type="button"
                        onClick={() => setActiveSlide(idx)}
                        aria-label={`Ir a diapositiva ${idx + 1}`}
                        className={cn(
                          "h-2 rounded-full transition-all",
                          idx === activeSlide ? "w-5 bg-sand" : "w-2 bg-white/25",
                        )}
                      />
                    ))}
                  </div>
                </div>
                <h3 className="mt-1.5 font-[family-name:var(--font-display)] text-base font-semibold leading-snug text-bone sm:text-lg">
                  {QUALITY_SLIDES[activeSlide].title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-bone/80 sm:text-sm">
                  {QUALITY_SLIDES[activeSlide].subtitle}
                </p>
              </div>
            </div>
          </div>

          <div data-qual-list className="space-y-3.5 sm:space-y-4 lg:col-span-6 lg:pt-10">
            {QUALITY_PILLARS.map((pillar) => (
              <div
                key={pillar.code}
                data-qual-pillar
                className="rounded-2xl border border-line bg-bone p-5 transition-colors hover:border-ink/25 sm:p-7"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-xs font-medium tracking-widest text-sage-deep">
                    {pillar.code}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sage/15 px-3 py-1 text-[11px] font-medium text-sage-deep">
                    <CheckIcon size={13} />
                    Estándar Verificado
                  </span>
                </div>
                <h3 className="display-s mt-2.5 text-ink sm:mt-3">{pillar.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-mute sm:mt-2 sm:text-base">
                  {pillar.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
