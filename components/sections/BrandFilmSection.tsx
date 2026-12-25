"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckIcon, VerifiedBadgeIcon } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";

type TechnicalSpecTab = {
  id: string;
  code: string;
  name: string;
  shortTab: string;
  imageUrl: string;
  secondaryImageUrl: string;
  imageAlt: string;
  skuBadge: string;
  materialsAndDimensions: string;
  dogMeasurementGuide: string;
  boxEquivalence: string;
  careAndWarnings: string;
  productHref: string;
};

const TECHNICAL_TABS: TechnicalSpecTab[] = [
  {
    id: "galletas-higado",
    code: "FICHA TÉCNICA 01",
    name: "Hígados de Cerdo y Premios Horneados · SAMBA Pets",
    shortTab: "01 · Hígados de Cerdo (SNK-001)",
    imageUrl: "/images/products/IMG_7046.webp",
    secondaryImageUrl: "/images/products/IMG_7055.webp",
    imageAlt: "Empaque real SAMBA Pets Hígados de Cerdo Snack 100% Natural Libre de Carnaza junto a tiras deshidratadas",
    skuBadge: "SKU: SNK-001-UND / PACK3 / CAJA12",
    materialsAndDimensions:
      "Snack 100 % natural libre de carnaza, elaborado con hígado seleccionado deshidratado sin conservantes ni colorantes artificiales. Alta palatabilidad y fácil digestión. Empaque Doypack kraft con ventana frontal y cierre hermético zipper.",
    dogMeasurementGuide:
      "Qué medir en el perro (kg y cm): Pesa al perro en kilogramos (kg) y mide su altura a la cruz en centímetros (cm). • Razas Pequeñas (2–10 kg · 20–35 cm): 1–2 porciones/día. • Medianas (11–25 kg · 36–50 cm): 2–4 porciones/día. • Grandes (26–45+ kg · 51–70 cm): 4–6 porciones/día.",
    boxEquivalence:
      "Venta por unidad individual, Pack Ahorro (3 bolsas) o Caja Mayorista (contiene 12 bolsas individuales y descuenta 12 unidades del inventario físico).",
    careAndWarnings:
      "Mantener el zipper cerrado en lugar fresco (< 25 °C). Uso exclusivo para perros mayores de 3 meses. Dejar siempre agua fresca disponible. Garantía oficial de frescura y sellado Samba Pet.",
    productHref: "/products/galletas-de-higado-samba-pet",
  },
  {
    id: "alimento-seco",
    code: "FICHA TÉCNICA 02",
    name: "Patas de Pollo Deshidratadas y Nutrición Balanceada · SAMBA Pets",
    shortTab: "02 · Patas de Pollo y Nutrición (ALI-001)",
    imageUrl: "/images/products/IMG_7047.webp",
    secondaryImageUrl: "/images/products/IMG_7057.webp",
    imageAlt: "Empaque real SAMBA Pets junto a patas de pollo deshidratadas 100% naturales libres de carnaza",
    skuBadge: "SKU: ALI-001-UND / PACK3 / CAJA10",
    materialsAndDimensions:
      "100 % natural libre de carnaza, rico en colágeno natural, glucosamina y proteína de alta digestibilidad sin conservantes ni colorantes. Pesado gramo a gramo en báscula digital de acero inoxidable y termosellado en bolsa de barrera.",
    dogMeasurementGuide:
      "Qué medir en el perro (kg y cm): Mide el peso corporal en kilogramos (kg) y el contorno de pecho en centímetros (cm): • 2–5 kg (pecho 28–42 cm): 55–110 g/día. • 6–15 kg (pecho 43–58 cm): 120–230 g/día. • 16–30 kg (pecho 59–76 cm): 240–390 g/día. • 31–45+ kg (pecho 77–95 cm): 400–540 g/día.",
    boxEquivalence:
      "Venta por unidad (1 bolsa), Pack Trimestral (3 bolsas) o Caja Mayorista (contiene 10 bolsas individuales y descuenta 10 unidades del inventario base).",
    careAndWarnings:
      "Supervisar la masticación y mantener agua fresca al alcance del perro. Conservar sobre superficie seca y ventilada. Garantía de trazabilidad de lote por 6 meses.",
    productHref: "/products/alimento-seco-horneado-perros-samba-pet",
  },
  {
    id: "orejas-y-cachorros",
    code: "FICHA TÉCNICA 03",
    name: "Orejas de Cerdo Deshidratadas y Línea Razas Pequeñas · SAMBA Pets",
    shortTab: "03 · Orejas Deshidratadas (ALI-002)",
    imageUrl: "/images/products/IMG_7050.webp",
    secondaryImageUrl: "/images/products/IMG_7051.webp",
    imageAlt: "Empaque real SAMBA Pets junto a oreja de cerdo deshidratada 100% natural libre de carnaza",
    skuBadge: "SKU: ALI-002-500G / 1500G / CAJA10",
    materialsAndDimensions:
      "Orejas de cerdo 100 % naturales deshidratadas lentamente sin químicos, blanqueadores ni carnaza, junto a nutrición horneada de fácil digestión. Empaque Doypack kraft con ventana de inspección y cierre hermético de doble riel.",
    dogMeasurementGuide:
      "Qué medir en el perro (en kg y cm): Pesa a tu perro en kilogramos (kg) y mide su contorno de pecho (cm): • Cachorro o raza mini (1,5–4 kg · pecho 24–36 cm): 45–95 g/día. • Raza pequeña o mediana (5–15 kg · pecho 37–58 cm): 100–210 g/día.",
    boxEquivalence:
      "Venta por unidad individual, presentación ahorro (x3 unidades) o Caja Mayorista (contiene 10 unidades y descuenta 10 unidades del inventario físico).",
    careAndWarnings:
      "Mantener el cierre de doble riel sellado en lugar fresco (< 25 °C). Garantía de 6 meses sobre frescura de lote e integridad del termosellado.",
    productHref: "/products/pouch-dispensador-hermetico-paseo-samba-pet",
  },
  {
    id: "kit-integral",
    code: "FICHA TÉCNICA 04",
    name: "Combo Completo SAMBA Pets (Hígados + Patas de Pollo + Nutrición)",
    shortTab: "04 · Combo Completo (KIT-001)",
    imageUrl: "/images/products/IMG_7036.webp",
    secondaryImageUrl: "/images/products/IMG_7058.webp",
    imageAlt: "Empaque Doypack kraft SAMBA Pets sellado con ventana frontal transparente",
    skuBadge: "SKU: KIT-001-SAMBA (Combo BOM)",
    materialsAndDimensions:
      "Reúne nuestras referencias 100 % naturales libres de carnaza en una sola compra con ahorro directo: Nutrición Principal (1 kg) + 2 bolsas de Snacks Deshidratados SAMBA Pets. Peso neto total: 1,4 kg.",
    dogMeasurementGuide:
      "Cubre tanto la alimentación diaria medida por kilogramo de peso corporal (kg) como los snacks naturales de masticación y premio según la talla del perro (cm).",
    boxEquivalence:
      "Al adquirir 1 Combo (KIT-001-SAMBA), el motor de inventario descuenta automáticamente cada componente del inventario físico mediante su lista de materiales (BOM).",
    careAndWarnings:
      "Mantener cada bolsa con su zipper hermético cerrado después de servir. Garantía integral Samba Pet sobre todas las bolsas del combo.",
    productHref: "/products/kit-entrenamiento-y-nutricion-perros-samba-pet",
  },
];

/**
 * Sección D — Cinematic Video Showcase (16:9) + Fichas Técnicas con Fotografía Real · SAMBA PET.
 */
export function BrandFilmSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const showcaseVideoRef = useRef<HTMLVideoElement>(null);
  const [activeTabIdx, setActiveTabIdx] = useState(0);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoSrcAttached, setVideoSrcAttached] = useState(false);
  const activeSpec = TECHNICAL_TABS[activeTabIdx] ?? TECHNICAL_TABS[0]!;

  // Defer secondary video download until visitor approaches section after scrolling or presses Play.
  // Pause on IntersectionObserver exit and tab visibilitychange without detaching src (prevents duplicate downloads).
  useEffect(() => {
    const vid = showcaseVideoRef.current;
    if (!vid) return;

    const pauseSafely = () => {
      vid.pause();
      setVideoPlaying(false);
    };

    const onVisibility = () => {
      if (document.hidden) pauseSafely();
    };
    document.addEventListener("visibilitychange", onVisibility);

    let hasUserScrolled = window.scrollY > 60;
    const onScrollOnce = () => {
      if (window.scrollY > 60) {
        hasUserScrolled = true;
      }
    };
    window.addEventListener("scroll", onScrollOnce, { passive: true });

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && hasUserScrolled && !prefersReducedMotion()) {
            if (!vid.getAttribute("src")) {
              vid.src = "/video/video-intro.mp4";
              vid.preload = "metadata";
              setVideoSrcAttached(true);
            }
            vid.play().then(() => setVideoPlaying(true)).catch(() => undefined);
          } else if (!entry.isIntersecting) {
            pauseSafely();
          }
        }
      },
      { threshold: 0.2, rootMargin: "80px 0px" },
    );

    io.observe(vid);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("scroll", onScrollOnce);
    };
  }, []);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const q = gsap.utils.selector(sectionRef);

      gsap.fromTo(
        q("[data-spec-reveal]"),
        { opacity: 0, y: 24 },
        {
          opacity: 1,
          y: 0,
          duration: 0.85,
          stagger: 0.08,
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
      id="fichas-tecnicas"
      aria-labelledby="specs-heading"
      className="relative overflow-hidden border-t border-line bg-[#FFF8F0] py-16 text-[#192B46] sm:py-24 md:py-28"
    >
      <div className="container-x">
        <div className="flex flex-col items-start justify-between gap-6 border-b border-line pb-8 lg:flex-row lg:items-end lg:pb-12">
          <div>
            <p data-spec-reveal className="eyebrow text-[#B94417]">
              03 · Video Comercial 16:9 y Fichas Fotográficas Reales
            </p>
            <h2 id="specs-heading" data-spec-reveal className="display-l mt-2.5 text-[#192B46] sm:mt-3">
              Transparencia En Cada Ingrediente Y Empaque.
            </h2>
            <p data-spec-reveal className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#273447] sm:text-base">
              Observa la presentación real en planta de nuestro empaque Doypack kraft <strong>Libre de Carnaza</strong> y consulta las fotografías reales, porciones según el peso en kg y equivalencia por caja mayorista.
            </p>
          </div>

          <div data-spec-reveal className="flex flex-wrap gap-2.5">
            <Link href="/products" className="btn btn-primary arrow-link">
              Ver productos <ArrowRight />
            </Link>
          </div>
        </div>

        {/* Teatro Cinematográfico 16:9 (video-intro.mp4 con Poster y Control de Reproducción) */}
        <div
          data-spec-reveal
          className="mt-8 overflow-hidden rounded-3xl border border-[#192B46]/15 bg-[#192B46] text-white shadow-xl"
        >
          <div className="grid items-center lg:grid-cols-12">
            <div className="relative aspect-video w-full overflow-hidden bg-[#111E33] lg:col-span-8">
              <video
                ref={showcaseVideoRef}
                data-video-src="/video/video-intro.mp4"
                data-src-attached={videoSrcAttached ? "true" : "false"}
                poster="/images/video-posters/video-intro-poster.webp"
                muted
                loop
                playsInline
                preload="none"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#111E33]/80 via-transparent to-transparent" />
              <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2 sm:bottom-4 sm:left-5 sm:right-5">
                <span className="rounded-full bg-[#B94417] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                  🎬 FILM OFICIAL 16:9 · SAMBA PETS EN PLANTA
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const v = showcaseVideoRef.current;
                    if (!v) return;
                    if (!v.getAttribute("src")) {
                      v.src = "/video/video-intro.mp4";
                      v.preload = "metadata";
                      setVideoSrcAttached(true);
                    }
                    if (v.paused) {
                      v.play().then(() => setVideoPlaying(true)).catch(() => undefined);
                    } else {
                      v.pause();
                      setVideoPlaying(false);
                    }
                  }}
                  aria-label={videoPlaying ? "Pausar video comercial" : "Reproducir video comercial"}
                  className="rounded-full border border-white/25 bg-[#111E33]/85 px-3.5 py-1 text-xs font-bold text-white backdrop-blur-md transition-colors hover:bg-[#B94417]"
                >
                  {videoPlaying ? "❚❚ Pausar" : "▶ Reproducir"}
                </button>
              </div>
            </div>

            <div className="space-y-4 p-6 sm:p-8 lg:col-span-4">
              <span className="eyebrow text-[#E2A856]">Presentación Real 100g</span>
              <h3 className="display-s text-white">
                Empaque Kraft con Ventana Frontal y Cierre Hermético Zipper.
              </h3>
              <p className="text-xs leading-relaxed text-[#FFF8F0]/85 sm:text-sm">
                Cada bolsa de <strong>SAMBA Pets</strong> lleva impresos nuestros 4 compromisos verificables: <strong>Alta Palatabilidad</strong>, <strong>Fácil Digestión</strong>, <strong>Sin Conservantes ni Colorantes</strong> y <strong>Apto para Todas las Razas</strong>.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                <div className="rounded-xl border border-white/15 bg-white/10 p-2.5">
                  <span className="block font-mono text-[10px] text-[#E2A856]">FÓRMULA</span>
                  <strong className="text-white">100 % Libre de Carnaza</strong>
                </div>
                <div className="rounded-xl border border-white/15 bg-white/10 p-2.5">
                  <span className="block font-mono text-[10px] text-[#E2A856]">BARRERA</span>
                  <strong className="text-white">Termosellado + Zipper</strong>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Selector de Fichas Técnicas */}
        <div
          data-spec-reveal
          className="no-scrollbar mt-7 flex snap-x snap-mandatory gap-2 overflow-x-auto pb-2"
          role="tablist"
          aria-label="Fichas técnicas de productos Samba Pet"
        >
          {TECHNICAL_TABS.map((tab, idx) => {
            const active = idx === activeTabIdx;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTabIdx(idx)}
                className={`shrink-0 snap-start rounded-xl border px-4 py-2.5 text-xs font-bold transition-colors ${
                  active
                    ? "border-[#192B46] bg-[#192B46] text-white shadow-xs"
                    : "border-[#192B46]/20 bg-white text-[#192B46] hover:border-[#B94417] hover:text-[#B94417]"
                }`}
              >
                {tab.shortTab}
              </button>
            );
          })}
        </div>

        {/* Tarjeta Interactiva de Ficha Documentada */}
        <div
          data-spec-reveal
          className="mt-6 grid items-stretch gap-8 rounded-3xl border border-line bg-white p-5 shadow-sm sm:p-8 lg:grid-cols-12 lg:gap-10"
        >
          <div className="flex flex-col justify-between lg:col-span-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-line bg-[#FFF8F0]">
                <Image
                  src={activeSpec.imageUrl}
                  alt={activeSpec.imageAlt}
                  fill
                  sizes="(min-width: 1024px) 38vw, 100vw"
                  className="object-cover transition-transform duration-700 hover:scale-105"
                />
                <div className="absolute left-3 top-3 rounded-full bg-[#192B46]/90 px-3 py-1 font-mono text-[11px] font-bold text-[#FFF8F0] backdrop-blur-xs">
                  {activeSpec.skuBadge}
                </div>
              </div>
            </div>
            <p className="mt-3 text-xs text-[#273447]">
              Fotografía real de producto y empaque original SAMBA Pets tomada en estudio y planta.
            </p>
          </div>

          <div className="flex flex-col justify-between space-y-5 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#F5EBDD] px-3 py-1 font-mono text-xs font-bold text-[#B94417]">
                  {activeSpec.code}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#192B46]">
                  <VerifiedBadgeIcon size={15} /> Documentación Técnica Verificada · SAMBA PET S.A.S.
                </span>
              </div>

              <h3 className="display-m mt-3 text-[#192B46]">{activeSpec.name}</h3>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-line bg-[#FFF8F0] p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B94417]">
                    1. Materiales, Ingredientes y Dimensiones
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#273447] sm:text-sm">
                    {activeSpec.materialsAndDimensions}
                  </p>
                </div>

                <div className="rounded-2xl border border-line bg-[#FFF8F0] p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B94417]">
                    2. Qué Medir en el Perro (en cm y kg)
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#273447] sm:text-sm">
                    {activeSpec.dogMeasurementGuide}
                  </p>
                </div>

                <div className="rounded-2xl border border-line bg-[#FFF8F0] p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#192B46]">
                    3. Unidades por Presentación y Caja
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#273447] sm:text-sm">
                    {activeSpec.boxEquivalence}
                  </p>
                </div>

                <div className="rounded-2xl border border-line bg-[#FFF8F0] p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#192B46]">
                    4. Cuidados, Advertencias y Garantía
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#273447] sm:text-sm">
                    {activeSpec.careAndWarnings}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#192B46]">
                <CheckIcon size={15} />
                <span>Stock sincronizado entre unidad individual y caja mayorista</span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Link href={activeSpec.productHref} className="btn btn-primary arrow-link">
                  Ver ficha y comprar <ArrowRight />
                </Link>
                <Link href="/distribuidores" className="btn btn-secondary">
                  Cotizar por volumen
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
