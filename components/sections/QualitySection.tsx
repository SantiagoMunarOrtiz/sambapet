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
    title: "¿Le sirve a mi grifo? Roscas M22 × 1 y M24 × 1",
    description:
      "Montaje directo en grifos con rosca externa M22 × 1 y montaje con adaptador incluido en grifos con rosca interna M24 × 1 (manual, pág. 36). Si tienes dudas, envíanos una foto de la boquilla por WhatsApp.",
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

  // Comparador interactivo "¿Cuánto gastaste en botellones este mes?" (Ejemplo Fonteva Bogotá: $14.000 COP / 17 L / 4 recargas)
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

        {/* COMPARADOR INTERACTIVO COLOMBIANO: "¿Cuánto gastaste en botellones este mes?" */}
        <div
          id="comparador-botellones"
          className="mt-14 rounded-3xl border-2 border-[#047857]/25 bg-white p-6 shadow-sm sm:mt-20 sm:p-10"
        >
          <div className="grid items-start gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#047857] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                  Calculadora Real para Hogares en Colombia
                </span>
                <span className="font-mono text-xs font-bold text-[#047857]">
                  Referencia: Geyser Euro 61005 ($303.999 COP con bono · $319.999 sin cupón)
                </span>
              </div>

              <h3 className="display-m text-ink">
                ¿Cuánto gastaste en botellones este mes?
              </h3>
              <p className="text-sm leading-relaxed text-mute sm:text-base">
                Mira tu última recarga. Multiplica lo que pagaste por las veces que pediste agua este mes. Con esa cifra puedes comparar lo que gastas hoy con el precio de tener tu filtro Geyser Euro en casa.
              </p>

              {/* Inputs interactivos para que cada persona escriba su propio precio, volumen y frecuencia */}
              <div className="grid grid-cols-1 gap-3.5 pt-2 sm:grid-cols-3">
                <label className="block rounded-2xl border border-line bg-bone/50 p-3.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-mute">
                    Precio por recarga (COP)
                  </span>
                  <input
                    type="number"
                    min={1000}
                    step={500}
                    value={jugPriceCop}
                    onChange={(e) => setJugPriceCop(Number(e.target.value))}
                    className="mt-1.5 h-10 w-full rounded-xl border border-line bg-white px-3 font-mono text-sm font-bold text-ink focus:border-[#047857] focus:outline-none"
                  />
                </label>

                <label className="block rounded-2xl border border-line bg-bone/50 p-3.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-mute">
                    Litros por botellón (L)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={jugVolumeLiters}
                    onChange={(e) => setJugVolumeLiters(Number(e.target.value))}
                    className="mt-1.5 h-10 w-full rounded-xl border border-line bg-white px-3 font-mono text-sm font-bold text-ink focus:border-[#047857] focus:outline-none"
                  />
                </label>

                <label className="block rounded-2xl border border-line bg-bone/50 p-3.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-mute">
                    Recargas al mes
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={jugRefillsPerMonth}
                    onChange={(e) => setJugRefillsPerMonth(Number(e.target.value))}
                    className="mt-1.5 h-10 w-full rounded-xl border border-line bg-white px-3 font-mono text-sm font-bold text-ink focus:border-[#047857] focus:outline-none"
                  />
                </label>
              </div>

              <div className="rounded-2xl border border-emerald-900/15 bg-[#ECFDF5]/60 p-4 text-xs leading-relaxed text-ink/90">
                <p>
                  <strong>Ejemplo colombiano documentado:</strong> En Bogotá,{" "}
                  <a
                    href="https://fonteva.com.co/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-[#047857] underline hover:text-ink"
                  >
                    Fonteva publica una recarga de 17 litros por $14.000 COP ↗
                  </a>{" "}
                  al entregar el envase vacío. Cuatro recargas a ese precio suman{" "}
                  <strong>$56.000 COP por 68 litros</strong> (es el precio de un proveedor y puede cambiar; arriba puedes escribir tu propio precio, volumen y frecuencia).
                </p>
                <p className="mt-2">
                  <strong>Qué significa el precio por litro:</strong> Con el kit Geyser Euro en{" "}
                  <strong>${kitActivePriceCop.toLocaleString("es-CO")} COP</strong> (con bono VIDECOL5; precio lista{" "}
                  ${kitListPriceCop.toLocaleString("es-CO")} COP), si el primer cartucho filtra{" "}
                  <strong>1.500 litros</strong> antes del recambio, el costo del kit equivale a{" "}
                  <strong>~${kitCostPerLiterAt1500L.toLocaleString("es-CO")} COP por litro</strong>. Si alcanza el máximo declarado por Geyser de{" "}
                  <strong>3.000 litros</strong>, equivale a{" "}
                  <strong>~${kitCostPerLiterAt3000L.toLocaleString("es-CO")} COP por litro</strong> (y en adelante solo reemplazas el cartucho Aragon Ref. 30050 por $44.999 COP / $42.749 COP con bono).{" "}
                  <span className="text-mute">
                    Estos cálculos consideran solo el kit; para estimar el gasto real del hogar también cuentan el agua del acueducto, el envío si aplica, el mantenimiento y los repuestos que use.
                  </span>
                </p>
              </div>
            </div>

            {/* Tarjeta de Resultado de la Comparación */}
            <div className="rounded-2xl border border-emerald-900/20 bg-char p-6 text-bone shadow-lg lg:col-span-5">
              <p className="font-mono text-xs uppercase tracking-widest text-sand">
                Tu Comparación en Vivo
              </p>
              <div className="mt-4 space-y-3 border-b border-white/15 pb-4 text-xs sm:text-sm">
                <div className="flex items-baseline justify-between">
                  <span className="text-bone/75">
                    Gastas al mes en botellones ({monthlyJugLiters} L):
                  </span>
                  <span className="font-mono text-base font-bold text-white">
                    ${monthlyJugSpendCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-bone/75">Gastas en 12 meses de recargas:</span>
                  <span className="font-mono text-base font-bold text-amber-300">
                    ${annualJugSpendCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-bone/75">Te cuesta cada litro en botellón:</span>
                  <span className="font-mono font-bold text-bone">
                    ~${jugCostPerLiterCop.toLocaleString("es-CO")} COP / L
                  </span>
                </div>
              </div>

              <div className="mt-4 space-y-2.5 text-xs sm:text-sm">
                <div className="flex items-baseline justify-between">
                  <span className="font-semibold text-emerald-300">
                    Kit Geyser Euro 61005 + Aragon 30050:
                  </span>
                  <span className="font-mono text-lg font-extrabold text-emerald-300">
                    ${kitActivePriceCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-xs text-bone/80">
                  <span>Costo del kit por litro (1.500 L – 3.000 L):</span>
                  <span className="font-mono font-bold text-emerald-300">
                    ${kitCostPerLiterAt3000L} – ${kitCostPerLiterAt1500L} COP / L
                  </span>
                </div>
                <p className="rounded-xl bg-white/10 p-3 text-xs leading-snug text-bone/90">
                  💡 Equivale a aproximadamente <strong>{monthsToRecoverKit} meses</strong> de tu gasto actual en recargas de botellón, con hasta <strong>3.000 litros</strong> de capacidad máxima declarada por Geyser.
                </p>
              </div>

              <div className="mt-5 flex flex-col gap-2.5">
                <Link
                  href="/products/quavite-chrome-pro"
                  className="btn btn-light arrow-link w-full justify-center text-xs font-extrabold"
                >
                  Comprar el filtro por ${kitActivePriceCop.toLocaleString("es-CO")} COP <ArrowRight />
                </Link>
                <Link
                  href="/products/cartucho-aragon-multietapa"
                  className="btn btn-ghost-light w-full justify-center text-xs"
                >
                  Ver repuesto Cartucho Aragon 30050 ($44.999 COP)
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* SECCIÓN ESTRATÉGICA DE ESTUDIOS, MANUALES Y EVIDENCIA DOCUMENTADA CON ENLACES */}
        <div
          id="estudios-geyser-euro"
          className="mt-14 rounded-3xl border border-line bg-bone p-6 shadow-xs sm:mt-16 sm:p-10"
        >
          <div className="max-w-3xl">
            <p className="eyebrow text-[#047857]">
              Evidencia Documentada · Qué Demuestra Cada Fuente
            </p>
            <h3 className="display-m mt-2 text-ink">
              Estudios, Manual Técnico y Pruebas del Geyser Euro 61005 + Aragon 30050
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-mute sm:text-base">
              Consulta directamente las fuentes técnicas oficiales del fabricante, la tabla de reducción de cloro en tres puntos de su vida útil (150 L, 1.000 L y 3.000 L) y las pruebas de uso doméstico antes de tomar tu decisión.
            </p>
          </div>

          <div className="mt-7 grid gap-5 lg:grid-cols-3">
            {SCIENTIFIC_SOURCES.map((src) => (
              <article
                key={src.title}
                className="flex flex-col justify-between rounded-2xl border border-emerald-950/15 bg-white p-5 shadow-2xs"
              >
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-3 py-1 text-[11px] font-bold text-[#047857]">
                    <VerifiedBadgeIcon size={13} />
                    <span>{src.badge}</span>
                  </span>
                  <h4 className="mt-3 text-base font-bold leading-snug text-ink">
                    {src.title}
                  </h4>
                  <p className="mt-2 text-xs leading-relaxed text-ink/85 sm:text-sm">
                    {src.finding}
                  </p>
                  <p className="mt-2.5 rounded-xl bg-bone/70 p-2.5 text-[11px] leading-relaxed text-mute">
                    <strong>Alcance documentado:</strong> {src.caveat}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3.5">
                  {src.links.map((lnk) => (
                    <a
                      key={lnk.href}
                      href={lnk.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-3 py-1.5 text-xs font-bold text-[#047857] transition-colors hover:bg-[#047857] hover:text-white"
                    >
                      <span>{lnk.label}</span>
                      <span aria-hidden>↗</span>
                    </a>
                  ))}
                </div>
              </article>
            ))}
          </div>

          {/* Los 5 Ángulos Estratégicos de Decisión Rápida */}
          <div className="mt-8 border-t border-line pt-7">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#047857]">
              5 Razones Prácticas para Pasar del Botellón al Geyser Euro en tu Cocina
            </p>
            <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {STRATEGIC_AD_HOOKS.map((hook) => (
                <div
                  key={hook.angle}
                  className="flex flex-col justify-between rounded-2xl border border-line bg-white p-4"
                >
                  <div>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#047857]">
                      {hook.angle}
                    </span>
                    <p className="mt-2 text-xs font-medium leading-relaxed text-ink">
                      {hook.text}
                    </p>
                  </div>
                  {"external" in hook && hook.external ? (
                    <a
                      href={hook.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold text-[#047857] underline hover:text-ink"
                    >
                      <span>{hook.ctaLabel}</span>
                      <span aria-hidden>↗</span>
                    </a>
                  ) : (
                    <Link
                      href={hook.href}
                      className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold text-[#047857] underline hover:text-ink"
                    >
                      <span>{hook.ctaLabel}</span>
                      <ArrowRight size={12} />
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
