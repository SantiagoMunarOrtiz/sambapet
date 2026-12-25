"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import { cn } from "@/lib/utils";

type ProcessStep = {
  number: string;
  title: string;
  summary: string;
  detail: string;
};

const PROCESS_STEPS: ProcessStep[] = [
  {
    number: "01",
    title: "Materia Prima 100 % Natural y Libre de Carnaza",
    summary: "Hígados de cerdo, patas de pollo y orejas seleccionadas",
    detail:
      "Cada lote utiliza cortes reales 100 % naturales, completamente libres de carnaza, blanqueadores o harinas de relleno, garantizando fácil digestión y alta palatabilidad.",
  },
  {
    number: "02",
    title: "Deshidratación Controlada sin Conservantes ni Colorantes",
    summary: "Preservación natural de proteína, colágeno y aroma",
    detail:
      "Deshidratamos a temperatura controlada para conservar intactos los nutrientes, la textura crocante y el aroma natural sin añadir conservantes químicos ni colorantes artificiales.",
  },
  {
    number: "03",
    title: "Pesaje Digital Gramo a Gramo en Acero Inoxidable",
    summary: "Control en báscula digital industrial (Contenido Neto 100g)",
    detail:
      "Pesamos cada porción en báscula digital de acero inoxidable para asegurar el contenido neto exacto y la uniformidad de las piezas antes de pasar a la línea de sellado.",
  },
  {
    number: "04",
    title: "Termosellado Industrial en Banda Continua",
    summary: "Sellado hermético primario en bolsa interna de barrera",
    detail:
      "Nuestra selladora continua en acero inoxidable termosella cada bolsa interna de protección para aislar los snacks de la humedad ambiental y preservar su crocancia.",
  },
  {
    number: "05",
    title: "Empaque Final Doypack Kraft con Ventana y Zipper",
    summary: "Doble protección + ventana de inspección frontal",
    detail:
      "Empacamos en bolsa Doypack kraft con cierre hermético zipper y ventana frontal transparente que permite verificar visualmente la calidad real de cada pieza.",
  },
  {
    number: "06",
    title: "Despacho Directo al Detal y por Caja Mayorista",
    summary: "Envíos nacionales para tutores, veterinarias y pet shops",
    detail:
      "Despachamos desde una unidad para tu perro o por cajas mayoristas con inventario sincronizado en tiempo real a toda Colombia.",
  },
];

type PlantMediaItem = {
  id: string;
  code: string;
  title: string;
  detail: string;
  mediaType: "video" | "image";
  videoSrc?: string;
  posterSrc: string;
  aspectClass: string;
  alt: string;
};

const PLANT_MEDIA_GALLERY: PlantMediaItem[] = [
  {
    id: "plant-vid-dosing",
    code: "ETAPA 01 · TOLVA DOSIFICADORA",
    title: "Empaque Kraft SAMBA Pets Bajo Tolva Industrial",
    detail:
      "Empaque Doypack kraft SAMBA Pets (Hígados de Cerdo · 100g) en estación de llenado en acero inoxidable.",
    mediaType: "video",
    videoSrc: "/video/video-intro2.mp4",
    posterSrc: "/images/video-posters/video-intro2-poster.webp",
    aspectClass: "aspect-[9/14] max-h-[520px]",
    alt: "Empaque Doypack SAMBA Pets Hígados de Cerdo bajo tolva en acero inoxidable",
  },
  {
    id: "plant-vid-sealing",
    code: "ETAPA 02 · TERMOSELLADO",
    title: "Selladora Continua en Acero Inoxidable",
    detail:
      "Termosellado continuo en banda transportadora de bolsas internas de barrera con snacks deshidratados Samba Pet.",
    mediaType: "video",
    videoSrc: "/video/video1.mp4",
    posterSrc: "/images/video-posters/video1-poster.webp",
    aspectClass: "aspect-[9/14] max-h-[520px]",
    alt: "Máquina selladora continua en acero inoxidable sellando snacks Samba Pet",
  },
  {
    id: "plant-vid-weighing",
    code: "ETAPA 03 · PESAJE DIGITAL",
    title: "Control de Peso en Báscula Digital de Planta",
    detail:
      "Verificación gramo a gramo en báscula digital de acero inoxidable antes del sellado hermético.",
    mediaType: "video",
    videoSrc: "/video/video2.mp4",
    posterSrc: "/images/video-posters/video2-poster.webp",
    aspectClass: "aspect-[9/14] max-h-[520px]",
    alt: "Pesaje en báscula digital industrial de patas de pollo deshidratadas Samba Pet",
  },
  {
    id: "plant-img-bag",
    code: "ETAPA 04 · CONTROL EN PLANTA",
    title: "Inspección de Empaque Kraft SAMBA Pets (100g)",
    detail:
      "Control de calidad sobre cada bolsa Doypack kraft SAMBA Pets (Libre de Carnaza · Sin Conservantes ni Colorantes).",
    mediaType: "image",
    posterSrc: "/images/slide/slide-1.webp",
    aspectClass: "aspect-[4/5] max-h-[520px]",
    alt: "Operaria en planta con delantal oficial SAMBA Pets verificando bolsa de Hígados de Cerdo",
  },
];

/**
 * Sección E — Calidad de Producto, Pesaje Digital y Termosellado Real en Planta de SAMBA PET.
 */
export function ManufacturingSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const activeMedia =
    PLANT_MEDIA_GALLERY[activeMediaIdx] ?? PLANT_MEDIA_GALLERY[0]!;

  // Defer secondary plant video download until visitor approaches section after scrolling or presses Play.
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || activeMedia.mediaType !== "video" || !activeMedia.videoSrc) return;

    const pauseSafely = () => {
      vid.pause();
      setIsPlaying(false);
    };
    const onVisibility = () => {
      if (document.hidden) pauseSafely();
    };
    document.addEventListener("visibilitychange", onVisibility);

    let hasUserScrolled = window.scrollY > 60;
    const onScrollOnce = () => {
      if (window.scrollY > 60) hasUserScrolled = true;
    };
    window.addEventListener("scroll", onScrollOnce, { passive: true });

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && hasUserScrolled && !prefersReducedMotion()) {
            if (!vid.getAttribute("src") && activeMedia.videoSrc) {
              vid.src = activeMedia.videoSrc;
              vid.preload = "metadata";
            }
            vid.play().then(() => setIsPlaying(true)).catch(() => undefined);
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
  }, [activeMediaIdx, activeMedia.mediaType, activeMedia.videoSrc]);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const q = gsap.utils.selector(sectionRef);

      gsap.fromTo(
        q("[data-mfg-reveal]"),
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

  const togglePlayPause = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (!vid.getAttribute("src") && activeMedia.videoSrc) {
      vid.src = activeMedia.videoSrc;
      vid.preload = "metadata";
    }
    if (vid.paused) {
      vid.play().then(() => setIsPlaying(true)).catch(() => undefined);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  return (
    <section
      ref={sectionRef}
      id="manufacturing"
      aria-labelledby="mfg-heading"
      className="relative overflow-hidden border-t border-line bg-[#192B46] py-16 text-[#FFF8F0] sm:py-24 md:py-32"
    >
      <div className="container-x">
        <div className="grid items-end gap-6 border-b border-white/15 pb-10 lg:grid-cols-12 lg:pb-14">
          <div className="lg:col-span-7">
            <p data-mfg-reveal className="eyebrow text-[#E2A856]">
              02 · Producción, Pesaje Digital y Termosellado en Planta
            </p>
            <h2 id="mfg-heading" data-mfg-reveal className="display-l mt-2.5 text-white sm:mt-3">
              Preparación 100 % Natural Y Sellado De Alta Barrera.
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p data-mfg-reveal className="lede text-[#FFF8F0]/85">
              Conoce cómo dosificamos, pesamos gramo a gramo en báscula digital de acero inoxidable y termosellamos cada bolsa interna antes de empacarla en su Doypack kraft con cierre zipper.
            </p>
          </div>
        </div>

        {/* Visor de Videos Reales de Planta (video1.mp4, video2.mp4, video-intro2.mp4) + Etapas */}
        <div className="mt-10 grid items-start gap-8 lg:mt-14 lg:grid-cols-12 lg:gap-12">
          <div data-mfg-reveal className="lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-white/15 bg-[#111E33] shadow-2xl">
              <div className="relative flex w-full items-center justify-center overflow-hidden bg-[#0B1424] p-4 sm:p-6">
                <div
                  className={cn(
                    "relative w-full max-w-[340px] overflow-hidden rounded-2xl border border-white/15 bg-[#192B46] shadow-xl",
                    activeMedia.aspectClass,
                  )}
                >
                  {activeMedia.mediaType === "video" && activeMedia.videoSrc ? (
                    <>
                      <video
                        key={activeMedia.videoSrc}
                        ref={videoRef}
                        data-video-src={activeMedia.videoSrc}
                        poster={activeMedia.posterSrc}
                        muted
                        loop
                        playsInline
                        preload="none"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={togglePlayPause}
                        aria-label={isPlaying ? "Pausar video de planta" : "Reproducir video de planta"}
                        className="absolute right-3 top-3 z-10 rounded-full border border-white/25 bg-[#111E33]/80 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-md transition-colors hover:bg-[#B94417]"
                      >
                        {isPlaying ? "❚❚ Pausar" : "▶ Reproducir"}
                      </button>
                    </>
                  ) : (
                    <Image
                      src={activeMedia.posterSrc}
                      alt={activeMedia.alt}
                      fill
                      sizes="(min-width: 1024px) 360px, 90vw"
                      className="object-cover"
                    />
                  )}
                </div>
              </div>

              <div className="border-t border-white/10 bg-[#111E33] px-5 py-4">
                <span className="rounded-full bg-[#B94417] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                  {activeMedia.code}
                </span>
                <h3 className="display-s mt-2 text-white">{activeMedia.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#FFF8F0]/85 sm:text-sm">
                  {activeMedia.detail}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-white/10 bg-[#0E192B] p-3 sm:grid-cols-4 sm:p-4">
                {PLANT_MEDIA_GALLERY.map((item, idx) => {
                  const active = idx === activeMediaIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveMediaIdx(idx)}
                      className={cn(
                        "rounded-xl border p-2.5 text-left transition-all",
                        active
                          ? "border-[#E2A856] bg-white/15 text-white shadow-xs"
                          : "border-white/10 bg-white/[0.04] text-[#FFF8F0]/75 hover:border-white/30 hover:text-white",
                      )}
                    >
                      <span className="block font-mono text-[10px] font-bold text-[#E2A856]">
                        {item.code.split(" · ")[0]}
                      </span>
                      <span className="mt-1 line-clamp-1 block text-xs font-semibold">
                        {item.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 6 Etapas Reales del Proceso de Preparación y Empaque */}
          <div className="space-y-3.5 lg:col-span-6">
            {PROCESS_STEPS.map((step) => (
              <div
                key={step.number}
                data-mfg-reveal
                className="rounded-2xl border border-white/12 bg-white/[0.05] p-4 backdrop-blur-xs transition-colors hover:border-[#E2A856]/40 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#E2A856]">
                    ETAPA {step.number}
                  </span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#FFF8F0]/90">
                    {step.summary}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-bold text-white">{step.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#FFF8F0]/80 sm:text-sm">
                  {step.detail}
                </p>
              </div>
            ))}

            <div data-mfg-reveal className="flex flex-wrap gap-3 pt-3">
              <Link href="/products" className="btn btn-primary arrow-link flex-1">
                Ver productos <ArrowRight />
              </Link>
              <Link
                href="/distribuidores#formulario-distribuidor"
                className="btn btn-ghost-light flex-1"
              >
                Quiero ser distribuidor
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
