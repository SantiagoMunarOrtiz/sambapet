"use client";

import Image from "next/image";
import Link from "next/link";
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
    title: "Una sola llave para llenar la jarra y lavar los platos",
    description:
      "Gira la palanca para servir agua filtrada en tu vaso, llenar el termo o preparar el tinto. Cuando vayas a lavar los platos, vuelve al chorro normal. Incluye filtro Geyser Euro (Ref. 61005) y cartucho Aragon (Ref. 30050).",
  },
  {
    code: "Q—02",
    title: "Reducción de cloro en 3 puntos: 99 %, 95 % y 95 %",
    description:
      "Geyser reporta en su manual oficial (pág. 35) que el filtro Euro redujo el cloro un 99 % a los 150 litros y un 95 % tanto a los 1.000 como a los 3.000 litros, a un caudal recomendado de hasta 0,5 L/min.",
  },
  {
    code: "Q—03",
    title: "Sirve para todo tipo de filtro y grifo de cocina",
    description:
      "Compatible con todo tipo de filtro y grifo doméstico gracias a su kit de adaptadores universales incluidos (montaje directo en rosca externa M22 × 1 y adaptador para rosca interna M24 × 1, manual pág. 36). Si tienes dudas, envíanos una foto por WhatsApp.",
  },
  {
    code: "Q—04",
    title: "Regeneración cada 300–500 L · Hasta 3.000 L totales",
    description:
      "Geyser sitúa la regeneración entre 300 y 500 L según el agua de entrada, con un máximo total de 3.000 L por cartucho. Al final de su vida útil conservas el filtro y solo reemplazas el cartucho Aragon 30050 ($44.999 COP).",
  },
];

const SCIENTIFIC_SOURCES = [
  {
    badge: "Fuente 01 · Manual Oficial Geyser (Págs. 35–36)",
    title: "Manual Geyser Euro (Ref. 61005) y Ficha del Cartucho Aragon (Ref. 30050)",
    finding:
      "Ambos documentos reportan para el cloro la secuencia 99 % a los 150 litros, 95 % a los 1.000 litros y 95 % a los 3.000 litros a un caudal recomendado de hasta 0,5 L/min, además del montaje en roscas M22 × 1 y M24 × 1 y regeneración cada 300–500 L.",
    caveat:
      "Valores publicados por el fabricante para agua fría de red potable; el desempeño exacto depende de la calidad del agua de entrada y del mantenimiento.",
    links: [
      {
        label: "Ficha oficial Geyser Euro 61005",
        href: "https://geyser.com/catalog/filters_for_kitchen/geyser-euro/",
      },
      {
        label: "Catálogo Cartucho Aragon 30050",
        href: "https://geyser.com/catalog/cartridges/",
      },
    ],
  },
  {
    badge: "Fuente 02 · Comparativa Independiente (Abril 2026)",
    title: "Comparativa práctica de uso en EL PAÍS Escaparate",
    finding:
      "Evaluación doméstica del Geyser Euro instalado en grifos de cocina reales: destaca la comodidad de la palanca desviadora, la percepción de mejor sabor frente al agua clorada de la llave y la importancia de verificar el tipo de boquilla antes de comprar.",
    caveat:
      "Las apreciaciones de sabor corresponden a una experiencia práctica de uso doméstico; revisa siempre la rosca M22 × 1 / M24 × 1 de tu llave.",
    links: [
      {
        label: "Ver sección de pruebas en EL PAÍS Escaparate",
        href: "https://elpais.com/escaparate/",
      },
    ],
  },
  {
    badge: "Fuente 03 · Laboratorio y Alcance Sanitario",
    title: "Ensayo del Institut Pasteur de Lille (2014) y Guía CDC sobre Filtros Domésticos",
    finding:
      "El documento histórico del Institut Pasteur de Lille (3 de septiembre de 2014) evalúa el material filtrante identificado como Aragon Bio. En el hogar, el Geyser Euro 61005 + Aragon 30050 está diseñado para mejorar el agua fría de una red de agua potable municipal.",
    caveat:
      "Transparencia técnica VIDECOL: el ensayo de Lille corresponde a Aragon Bio; para alertas sanitarias en el acueducto sigue siempre las indicaciones de la autoridad local.",
    links: [
      {
        label: "Investigación y patentes Geyser Aragon",
        href: "https://geyser.com/company/technology/",
      },
      {
        label: "Guía CDC sobre filtros de agua domésticos",
        href: "https://www.cdc.gov/healthywater/drinking/home-water-treatment/",
      },
    ],
  },
] as const;

const STRATEGIC_AD_HOOKS = [
  {
    angle: "Comodidad",
    text: "¿Quién sube el próximo botellón? Con Geyser Euro, la jarra se llena en la cocina.",
    ctaLabel: "Ver el filtro",
    href: "/products/quavite-chrome-pro",
  },
  {
    angle: "Gasto",
    text: "¿Cuánto te costaron tus últimas cuatro recargas de agua? Saca la cuenta y conoce el filtro para grifo de Geyser.",
    ctaLabel: "Ver precio del kit ($303.999)",
    href: "/products/quavite-chrome-pro",
  },
  {
    angle: "Sabor",
    text: "¿El agua de tu llave te sabe a cloro? Conoce el Geyser Euro y mira cuánto cloro reporta reducir en tres puntos de su vida útil.",
    ctaLabel: "Ver los resultados",
    href: "#estudios-geyser-euro",
  },
  {
    angle: "Uso diario",
    text: "Tu próximo tinto empieza en la llave. Gira la palanca, llena la olla con agua filtrada y ponla al fuego.",
    ctaLabel: "Ver cómo funciona",
    href: "/products/quavite-chrome-pro",
  },
  {
    angle: "Compatibilidad",
    text: "Antes de comprar un filtro, mira la punta de tu grifo. Con una foto te ayudamos a saber si el Geyser Euro encaja.",
    ctaLabel: "Revisar mi grifo por WhatsApp",
    href: "https://wa.me/573155894782?text=Hola%20VIDECOL%2C%20quiero%20enviar%20una%20foto%20de%20la%20boquilla%20de%20mi%20grifo%20para%20confirmar%20si%20le%20sirve%20el%20Geyser%20Euro%2061005.",
    external: true,
  },
] as const;

export function QualitySection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const [activeEvidenceTab, setActiveEvidenceTab] = useState<
    "BACTERIAS" | "CLORO" | "COMPATIBILIDAD" | "COMPARADOR"
  >("BACTERIAS");

  // Comparador interactivo "¿Cuánto gastaste en botellones este mes?" (Ejemplo Bogotá: $14.000 COP / 17 L / 4 recargas)
  const [jugPriceCop, setJugPriceCop] = useState<number>(14000);
  const [jugVolumeLiters, setJugVolumeLiters] = useState<number>(17);
  const [jugRefillsPerMonth, setJugRefillsPerMonth] = useState<number>(4);

  const safePrice = Math.max(1000, jugPriceCop || 0);
  const safeVolume = Math.max(1, jugVolumeLiters || 17);
  const safeRefills = Math.max(1, jugRefillsPerMonth || 1);
  const monthlyJugSpendCop = safePrice * safeRefills;
  const monthlyJugLiters = safeVolume * safeRefills;
  const annualJugSpendCop = monthlyJugSpendCop * 12;
  const jugCostPerLiterCop = Math.round(safePrice / safeVolume);
  const kitActivePriceCop = 303999; // $319.999 - 5% bono VIDECOL5 (-$16.000)
  const kitListPriceCop = 319999;
  const kitCostPerLiterAt1500L = Math.round(kitActivePriceCop / 1500);
  const kitCostPerLiterAt3000L = Math.round(kitActivePriceCop / 3000);
  const monthsToRecoverKit = Math.max(
    1,
    Number((kitActivePriceCop / Math.max(1, monthlyJugSpendCop)).toFixed(1)),
  );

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
                    Geyser Euro 61005 + Aragon 30050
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

        {/* CENTRO INTERACTIVO EN PESTAÑAS: Evidencias de Bacterias, Cloro (99%·95%·95%), Compatibilidad y Ahorro vs. Botellones */}
        <div
          id="estudios-geyser-euro"
          className="mt-14 rounded-3xl border-2 border-[#047857]/30 bg-white p-5 shadow-md sm:mt-16 sm:p-8"
        >
          <div id="comparador-botellones" className="flex flex-col justify-between gap-4 border-b border-line pb-5 lg:flex-row lg:items-end">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#047857]">
                <VerifiedBadgeIcon size={13} />
                <span>Evidencia Técnica y Estudios Verificados · Geyser Euro 61005 + Aragon 30050</span>
              </span>
              <h3 className="display-m mt-2 text-ink">
                Explora por Pestañas Qué Hace el Filtro, Eliminación de Bacterias y Tu Ahorro
              </h3>
              <p className="mt-1 text-xs text-mute sm:text-sm">
                Selecciona cada pestaña para consultar las tablas de laboratorio, retención bacteriológica con plata activa (Ag+), reducción de cloro y calculadora frente a botellones.
              </p>
            </div>

            <Link
              href="/products/quavite-chrome-pro"
              className="btn arrow-link shrink-0 bg-[#047857] text-xs font-extrabold text-white hover:bg-[#065f46]"
            >
              Comprar Filtro ($303.999 COP) <ArrowRight />
            </Link>
          </div>

          {/* Barra de 4 Pestañas Interactivas */}
          <div
            role="tablist"
            aria-label="Evidencias técnicas del filtro Geyser Euro"
            className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
          >
            {(
              [
                {
                  id: "BACTERIAS",
                  badge: "Pestaña 01 · Microbiología",
                  label: "🦠 Eliminación de Bacterias y Plata (Ag+)",
                },
                {
                  id: "CLORO",
                  badge: "Pestaña 02 · Manual Pág. 35",
                  label: "🧪 Cloro (99% · 95% · 95%) y Metales",
                },
                {
                  id: "COMPATIBILIDAD",
                  badge: "Pestaña 03 · Compatibilidad Total",
                  label: "🔧 Sirve para todo tipo de filtro y grifo",
                },
                {
                  id: "COMPARADOR",
                  badge: "Pestaña 04 · Ahorro en Casa",
                  label: "💰 ¿Cuánto gastaste en botellones?",
                },
              ] as const
            ).map((tab) => {
              const isSelected = activeEvidenceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveEvidenceTab(tab.id)}
                  className={cn(
                    "flex flex-col items-start rounded-2xl border-2 p-3.5 text-left transition-all",
                    isSelected
                      ? "border-[#047857] bg-[#047857] text-white shadow-sm"
                      : "border-emerald-950/15 bg-bone/60 text-ink hover:border-[#047857]/50 hover:bg-[#ECFDF5]/60",
                  )}
                >
                  <span
                    className={cn(
                      "font-mono text-[10px] font-bold uppercase tracking-wider",
                      isSelected ? "text-emerald-200" : "text-[#047857]",
                    )}
                  >
                    {tab.badge}
                  </span>
                  <span className="mt-1 text-xs font-extrabold leading-snug sm:text-sm">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Contenido Dinámico de la Pestaña Seleccionada */}
          <div className="mt-6 rounded-2xl border border-emerald-950/15 bg-bone/40 p-5 sm:p-7">
            {activeEvidenceTab === "BACTERIAS" && (
              <div className="grid items-start gap-6 lg:grid-cols-12">
                <div className="space-y-3.5 lg:col-span-7">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#047857] px-3 py-1 text-[11px] font-extrabold text-white">
                    🦠 Retención Bacteriológica + Plata Activa (Ag+) Anti-Reproducción
                  </span>
                  <h4 className="text-lg font-extrabold text-ink sm:text-xl">
                    Cómo actúa el polímero microporoso Aragon contra bacterias y microorganismos
                  </h4>
                  <p className="text-xs leading-relaxed text-ink/85 sm:text-sm">
                    El cartucho <strong>Aragon (Ref. 30050)</strong> combina <strong>microfiltración mecánica por laberinto globular</strong>, <strong>adsorción electrocinética</strong> e <strong>iones de plata metálica (Ag+)</strong> integrados en la estructura del polímero (no lavables), bloqueando el paso de bacterias y evitando que se multipliquen dentro del cartucho.
                  </p>

                  <div className="overflow-hidden rounded-2xl border border-emerald-950/15 bg-white">
                    <div className="bg-emerald-950 px-4 py-2.5 text-xs font-bold text-white">
                      Tabla de Evidencia Microbiológica y Alcance Sanitario Documentado
                    </div>
                    <div className="divide-y divide-line text-xs">
                      <div className="grid grid-cols-1 gap-1 p-3.5 sm:grid-cols-3">
                        <span className="font-bold text-ink">1. Estructura Anti-Descarga + Plata (Ag+)</span>
                        <span className="sm:col-span-2 text-ink/85">
                          La estructura de poros globulares atrapa microorganismos y partículas en suspensión, mientras la plata metálica incorporada inhibe la proliferación bacteriana dentro del cartucho durante toda su vida útil (hasta 3.000 L).
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-1 p-3.5 sm:grid-cols-3">
                        <span className="font-bold text-ink">2. Ensayo Institut Pasteur de Lille (3 sept 2014)</span>
                        <span className="sm:col-span-2 text-ink/85">
                          El ensayo de laboratorio del <em>Institut Pasteur de Lille</em> evaluó el polímero filtrante de la familia <strong>Aragon Bio</strong> frente a retención microbiológica. En el manual oficial del <strong>Geyser Euro (pág. 35)</strong> también se incluye la fila de desempeño sobre microorganismos y microplásticos para agua fría de acueducto.
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-1 p-3.5 sm:grid-cols-3">
                        <span className="font-bold text-ink">3. Uso previsto en Colombia</span>
                        <span className="sm:col-span-2 text-ink/85">
                          Diseñado para conectarse a la llave de agua fría de una red de agua potable municipal (caudal recomendado hasta 0,5 L/min). Si el acueducto emite una alerta sanitaria, sigue las indicaciones de la autoridad local.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-2xl border border-emerald-900/20 bg-char p-5 text-bone lg:col-span-5">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-sand">
                    Documentos y Verificación Directa
                  </p>
                  <p className="text-xs leading-relaxed text-bone/85">
                    Toda la información técnica está disponible aquí mismo sin enlaces rotos, y puedes contrastarla con las guías oficiales de tratamiento doméstico de agua:
                  </p>
                  <div className="space-y-2 pt-1">
                    <a
                      href="https://pasteur-lille.fr/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-left text-xs font-bold text-amber-300 hover:bg-white/20"
                    >
                      <span>🔬 Institut Pasteur de Lille (Francia · Laboratorio Oficial)</span>
                      <span aria-hidden>↗</span>
                    </a>
                    <a
                      href="https://www.who.int/es/news-room/fact-sheets/detail/drinking-water"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-left text-xs font-bold text-emerald-300 hover:bg-white/20"
                    >
                      <span>🌐 Guía OMS sobre calidad del agua potable doméstica</span>
                      <span aria-hidden>↗</span>
                    </a>
                    <a
                      href="https://geyser.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-left text-xs font-bold text-white hover:bg-white/20"
                    >
                      <span>🏢 Portal Oficial Geyser International (Tecnología Aragon)</span>
                      <span aria-hidden>↗</span>
                    </a>
                  </div>
                  <div className="pt-2">
                    <Link
                      href="/products/quavite-chrome-pro"
                      className="btn btn-light arrow-link w-full justify-center text-xs font-extrabold"
                    >
                      Comprar Geyser Euro 61005 ($303.999 COP) <ArrowRight />
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {activeEvidenceTab === "CLORO" && (
              <div className="grid items-start gap-6 lg:grid-cols-12">
                <div className="space-y-3.5 lg:col-span-7">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#047857] px-3 py-1 text-[11px] font-extrabold text-white">
                    🧪 Tabla Oficial Manual Geyser Euro (Página 35) · Ref. 61005 + Aragon 30050
                  </span>
                  <h4 className="text-lg font-extrabold text-ink sm:text-xl">
                    ¿Te molesta el sabor a cloro? Resultados en 3 puntos de la vida útil
                  </h4>
                  <p className="text-xs leading-relaxed text-ink/85 sm:text-sm">
                    Geyser reporta en su manual en español (pág. 35) que el filtro Euro redujo el cloro un <strong>99 % a los 150 litros</strong> y un <strong>95 % tanto a los 1.000 como a los 3.000 litros</strong>, recomendando filtrar a un caudal de <strong>hasta 0,5 litros por minuto</strong>:
                  </p>

                  <div className="overflow-hidden rounded-2xl border border-emerald-950/15 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-emerald-950 text-white">
                        <tr>
                          <th className="px-4 py-2.5 font-bold">Volumen Filtrado</th>
                          <th className="px-4 py-2.5 font-bold">Reducción de Cloro</th>
                          <th className="px-4 py-2.5 font-bold">Caudal Recomendado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        <tr>
                          <td className="px-4 py-2.5 font-mono font-bold text-ink">A los 150 Litros</td>
                          <td className="px-4 py-2.5 font-mono font-extrabold text-[#047857]">99 % de reducción</td>
                          <td className="px-4 py-2.5 text-mute">Hasta 0,5 L/min</td>
                        </tr>
                        <tr>
                          <td className="px-4 py-2.5 font-mono font-bold text-ink">A los 1.000 Litros</td>
                          <td className="px-4 py-2.5 font-mono font-extrabold text-[#047857]">95 % de reducción</td>
                          <td className="px-4 py-2.5 text-mute">Hasta 0,5 L/min</td>
                        </tr>
                        <tr>
                          <td className="px-4 py-2.5 font-mono font-bold text-ink">A los 3.000 Litros (Máx.)</td>
                          <td className="px-4 py-2.5 font-mono font-extrabold text-[#047857]">95 % de reducción</td>
                          <td className="px-4 py-2.5 text-mute">Hasta 0,5 L/min</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-3 rounded-2xl border border-emerald-900/20 bg-char p-5 text-bone lg:col-span-5">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-sand">
                    Uso Diario en Tu Cocina
                  </p>
                  <h5 className="text-base font-bold text-white">
                    Tu próximo tinto empieza en la llave
                  </h5>
                  <p className="text-xs leading-relaxed text-bone/85">
                    Gira la palanca para servir agua filtrada sin sabor a cloro en tu vaso, llenar el termo o preparar el café. Cuando vayas a lavar los platos, vuelve al chorro normal en un segundo.
                  </p>
                  <div className="space-y-2 pt-1">
                    <a
                      href="https://www.nsf.org/consumer-resources/articles/standards-water-treatment-systems"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-left text-xs font-bold text-amber-300 hover:bg-white/20"
                    >
                      <span>🛡️ NSF International — Estándares NSF/ANSI 42 y 53</span>
                      <span aria-hidden>↗</span>
                    </a>
                    <a
                      href="https://www.epa.gov/ground-water-and-drinking-water"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-left text-xs font-bold text-emerald-300 hover:bg-white/20"
                    >
                      <span>🔬 US EPA — Estándares de Agua Potable y Contaminantes</span>
                      <span aria-hidden>↗</span>
                    </a>
                  </div>
                  <div className="pt-2">
                    <Link
                      href="/products/quavite-chrome-pro"
                      className="btn btn-light arrow-link w-full justify-center text-xs font-extrabold"
                    >
                      Llevar Geyser Euro por $303.999 COP <ArrowRight />
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {activeEvidenceTab === "COMPATIBILIDAD" && (
              <div className="grid items-start gap-6 lg:grid-cols-12">
                <div className="space-y-3.5 lg:col-span-7">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#047857] px-3 py-1 text-[11px] font-extrabold text-white">
                    🔧 Compatibilidad Universal · Instalación en 3 Minutos (Manual Pág. 36)
                  </span>
                  <h4 className="text-lg font-extrabold text-ink sm:text-xl">
                    ✓ Sirve para todo tipo de filtro y grifo de cocina (Kit de adaptadores incluido)
                  </h4>
                  <p className="text-xs leading-relaxed text-ink/85 sm:text-sm">
                    El sistema y sus acoples universales están diseñados para que <strong>sirva para todo tipo de filtro y grifo de cocina en Colombia</strong>:
                  </p>
                  <ul className="space-y-2 rounded-2xl border border-emerald-950/15 bg-white p-4 text-xs text-ink/90">
                    <li>
                      • <strong>Compatible con todo tipo de filtro y grifería estándar:</strong> Incluye juego de adaptadores universales y empaques herméticos dentro de la caja.
                    </li>
                    <li>
                      • <strong>Grifos con rosca externa M22 × 1 y rosca interna M24 × 1:</strong> Montaje directo desenroscando la boquilla original o usando el adaptador metálico incluido (manual, pág. 36).
                    </li>
                    <li>
                      • <strong>¿Cuándo toca limpiar o cambiar el cartucho?:</strong> Geyser sitúa la regeneración aproximadamente entre <strong>300 y 500 litros</strong> según el agua de entrada, con un máximo total de <strong>3.000 litros por cartucho</strong>. Al terminar su vida útil, conservas el filtro y solo compras el <strong>Cartucho Aragon Ref. 30050 ($44.999 COP)</strong>.
                    </li>
                  </ul>
                </div>

                <div className="space-y-3 rounded-2xl border border-emerald-900/20 bg-char p-5 text-bone lg:col-span-5">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-sand">
                    Revisión Gratuita por WhatsApp
                  </p>
                  <h5 className="text-base font-bold text-white">
                    Envíanos una foto de la punta de tu grifo
                  </h5>
                  <p className="text-xs leading-relaxed text-bone/85">
                    Si tienes dudas antes de comprar, envíanos una foto de la boquilla de tu llave a nuestro WhatsApp oficial en Colombia y te confirmamos en minutos si encaja.
                  </p>
                  <div className="space-y-2 pt-2">
                    <a
                      href="https://wa.me/573155894782?text=Hola%20VIDECOL%2C%20quiero%20enviar%20una%20foto%20de%20la%20boquilla%20de%20mi%20grifo%20para%20confirmar%20si%20le%20sirve%20el%20Geyser%20Euro%2061005."
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn w-full justify-center bg-[#25D366] text-xs font-extrabold text-slate-950 hover:bg-[#1ebe5d]"
                    >
                      📷 Revisar mi grifo por WhatsApp (+57 315 589 4782) ↗
                    </a>
                    <Link
                      href="/products/cartucho-aragon-multietapa"
                      className="btn btn-ghost-light w-full justify-center text-xs"
                    >
                      Ver repuesto Cartucho Aragon 30050 ($44.999 COP)
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {activeEvidenceTab === "COMPARADOR" && (
              <div className="grid items-start gap-6 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#047857] px-3 py-1 text-[11px] font-extrabold text-white">
                    💰 Calculadora para Hogares en Colombia
                  </span>
                  <h4 className="text-lg font-extrabold text-ink sm:text-xl">
                    ¿Cuánto gastaste en botellones este mes?
                  </h4>
                  <p className="text-xs leading-relaxed text-mute sm:text-sm">
                    Escribe lo que pagas por cada recarga de botellón, sus litros y cuántas veces pides al mes para compararlo en vivo con el Geyser Euro 61005:
                  </p>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block rounded-2xl border border-line bg-white p-3">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-mute">
                        Precio recarga (COP)
                      </span>
                      <input
                        type="number"
                        min={1000}
                        step={500}
                        value={jugPriceCop}
                        onChange={(e) => setJugPriceCop(Number(e.target.value))}
                        className="mt-1.5 h-10 w-full rounded-xl border border-line bg-bone/40 px-3 font-mono text-sm font-bold text-ink focus:border-[#047857] focus:outline-none"
                      />
                    </label>

                    <label className="block rounded-2xl border border-line bg-white p-3">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-mute">
                        Litros botellón (L)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={jugVolumeLiters}
                        onChange={(e) => setJugVolumeLiters(Number(e.target.value))}
                        className="mt-1.5 h-10 w-full rounded-xl border border-line bg-bone/40 px-3 font-mono text-sm font-bold text-ink focus:border-[#047857] focus:outline-none"
                      />
                    </label>

                    <label className="block rounded-2xl border border-line bg-white p-3">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-mute">
                        Recargas al mes
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={jugRefillsPerMonth}
                        onChange={(e) => setJugRefillsPerMonth(Number(e.target.value))}
                        className="mt-1.5 h-10 w-full rounded-xl border border-line bg-bone/40 px-3 font-mono text-sm font-bold text-ink focus:border-[#047857] focus:outline-none"
                      />
                    </label>
                  </div>

                  <p className="rounded-2xl border border-emerald-900/15 bg-white p-3.5 text-xs leading-relaxed text-ink/85">
                    <strong>Referencia en Bogotá:</strong> Una recarga típica de <strong>17 litros cuesta $14.000 COP</strong> al entregar el envase vacío; 4 recargas al mes suman <strong>$56.000 COP por 68 litros</strong>. Con el kit Geyser Euro en <strong>${kitActivePriceCop.toLocaleString("es-CO")} COP</strong> (con bono VIDECOL5; lista ${kitListPriceCop.toLocaleString("es-CO")} COP), el costo del kit equivale a <strong>~${kitCostPerLiterAt1500L} COP/L</strong> a 1.500 L y <strong>~${kitCostPerLiterAt3000L} COP/L</strong> si alcanza el máximo de 3.000 L.
                  </p>
                </div>

                <div className="rounded-2xl border border-emerald-900/20 bg-char p-5 text-bone shadow-lg lg:col-span-5">
                  <p className="font-mono text-xs uppercase tracking-widest text-sand">
                    Tu Resultado en Vivo
                  </p>
                  <div className="mt-3 space-y-2.5 border-b border-white/15 pb-3.5 text-xs">
                    <div className="flex items-baseline justify-between">
                      <span className="text-bone/75">Gastas al mes ({monthlyJugLiters} L):</span>
                      <span className="font-mono text-sm font-bold text-white">
                        ${monthlyJugSpendCop.toLocaleString("es-CO")} COP
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-bone/75">Gastas al año en botellones:</span>
                      <span className="font-mono text-base font-bold text-amber-300">
                        ${annualJugSpendCop.toLocaleString("es-CO")} COP
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-bone/75">Costo por litro en botellón:</span>
                      <span className="font-mono font-bold text-bone">
                        ~${jugCostPerLiterCop.toLocaleString("es-CO")} COP / L
                      </span>
                    </div>
                  </div>

                  <div className="mt-3.5 space-y-2 text-xs">
                    <div className="flex items-baseline justify-between">
                      <span className="font-semibold text-emerald-300">
                        Kit Geyser Euro 61005 + Aragon 30050:
                      </span>
                      <span className="font-mono text-base font-extrabold text-emerald-300">
                        ${kitActivePriceCop.toLocaleString("es-CO")} COP
                      </span>
                    </div>
                    <p className="rounded-xl bg-white/10 p-2.5 text-[11px] leading-snug text-bone/90">
                      💡 Recuperas el valor del kit en <strong>~{monthsToRecoverKit} meses</strong> de recargas (~${kitCostPerLiterAt3000L} COP/L a 3.000 L).
                    </p>
                  </div>

                  <div className="mt-4">
                    <Link
                      href="/products/quavite-chrome-pro"
                      className="btn btn-light arrow-link w-full justify-center text-xs font-extrabold"
                    >
                      Comprar el filtro por ${kitActivePriceCop.toLocaleString("es-CO")} COP <ArrowRight />
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
