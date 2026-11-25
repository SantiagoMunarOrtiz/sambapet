"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckIcon,
  PauseIcon,
  PlayIcon,
  SoundOffIcon,
  SoundOnIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";
import { cn } from "@/lib/utils";

const MAN_FILTERING_VIDEO_SRC =
  "/video/Man_filtering_tap_water_1080p_20261027212155.mp4";
const MAN_FILTERING_VIDEO_ALIAS = "/video/man-filtering-tap-water.mp4";

type LabStudyEntry = {
  id: string;
  code: string;
  name: string;
  shortTab: string;
  whatItProves: string;
  labEvidence: string;
  metricBadge: string;
  beforeState: string;
  afterState: string;
  referenceDoc: string;
  referenceLinks: Array<{
    label: string;
    org: string;
    href: string;
  }>;
};

const LAB_STUDIES: LabStudyEntry[] = [
  {
    id: "eficacia-filtracion",
    code: "ESTUDIO 01",
    name: "Ensayo de eficacia de filtración",
    shortTab: "01 · Eficacia de filtración",
    whatItProves: "Qué porcentaje de determinados contaminantes reduce el filtro.",
    labEvidence:
      "En el manual técnico del Geyser Euro (Ref. 61005 con cartucho Aragon 30050, pág. 35), el fabricante reporta una reducción de cloro libre del 99 % a los 150 L, 95 % a los 1.000 L y 95 % a los 3.000 L a un caudal recomendado de hasta 0,5 L/min. Sirve para todo tipo de filtro y grifo de cocina.",
    metricBadge: "99 % → 95 % Eficacia en Cloro",
    beforeState: "Agua con cloro residual alto, óxido y partículas > 0,5 micras",
    afterState: "99 % (150 L) y 95 % (1.000–3.000 L) libre de cloro y turbidez",
    referenceDoc: "Manual Oficial Geyser Euro (Pág. 35) · Ref. 61005 + Aragon 30050",
    referenceLinks: [
      {
        org: "Geyser International",
        label: "Portal Oficial del Fabricante Geyser (Ref. 61005)",
        href: "https://geyser.com/",
      },
      {
        org: "CDC (EE. UU.)",
        label: "Guía CDC sobre Eficacia de Filtros de Agua Domésticos",
        href: "https://www.cdc.gov/drinking-water/about/about-choosing-home-water-filters.html",
      },
    ],
  },
  {
    id: "fisicoquimico-microbiologico",
    code: "ESTUDIO 02",
    name: "Análisis fisicoquímico y microbiológico",
    shortTab: "02 · Microbiológico y Bacterias",
    whatItProves: "La calidad del agua antes y después de filtrarla (retención de bacterias y microorganismos).",
    labEvidence:
      "El polímero microporoso Aragon combina filtración mecánica por laberinto globular, adsorción electrocinética y plata metálica activa (Ag+) integrada en la matriz del cartucho (evaluado en el ensayo del Institut Pasteur de Lille sobre Aragon Bio y en la tabla microbiológica del manual Geyser Euro, pág. 35), bloqueando bacterias e impidiendo su proliferación.",
    metricBadge: "Polímero Aragon + Plata Activa (Ag+)",
    beforeState: "Presencia potencial de microorganismos, bacterias y olor en tuberías",
    afterState: "Retención bacteriológica por laberinto Aragon + efecto bacteriostático Ag+",
    referenceDoc: "Institut Pasteur de Lille (2014 · Aragon Bio) & Manual Geyser Pág. 35",
    referenceLinks: [
      {
        org: "Institut Pasteur de Lille",
        label: "Portal Oficial Institut Pasteur de Lille (Francia)",
        href: "https://pasteur-lille.fr/",
      },
      {
        org: "OMS / WHO",
        label: "Organización Mundial de la Salud — Calidad del Agua Potable",
        href: "https://www.who.int/es/news-room/fact-sheets/detail/drinking-water",
      },
    ],
  },
  {
    id: "reduccion-contaminantes",
    code: "ESTUDIO 03",
    name: "Estudio de reducción de contaminantes",
    shortTab: "03 · Reducción de contaminantes",
    whatItProves: "Reducción de cloro, metales, microorganismos u otras sustancias específicas.",
    labEvidence:
      "La resina de intercambio iónico y el carbón activado con plata (Ag+) del núcleo Aragon 30050 capturan cloro libre, metales pesados disueltos (plomo, hierro, cadmio), pesticidas y microplásticos en el agua fría potable del acueducto, conservando el calcio y magnesio natural.",
    metricBadge: "4 Tecnologías en 1 Cartucho",
    beforeState: "Cloro, hierro disuelto, plomo, pesticidas y microplásticos",
    afterState: "Agua limpia, sin sabor metálico ni cloro, con minerales saludables",
    referenceDoc: "Ficha Técnica Cartucho Compuesto Aragon Ref. 30050",
    referenceLinks: [
      {
        org: "US EPA",
        label: "Agencia de Protección Ambiental (EPA) — Agua Potable y Contaminantes",
        href: "https://www.epa.gov/ground-water-and-drinking-water",
      },
      {
        org: "CDC (EE. UU.)",
        label: "CDC — Reducción de Cloro, Metales Pesados y Microorganismos",
        href: "https://www.cdc.gov/drinking-water/about/about-choosing-home-water-filters.html",
      },
    ],
  },
  {
    id: "vida-util-3000l",
    code: "ESTUDIO 04",
    name: "Ensayo de vida útil",
    shortTab: "04 · Ensayo de vida útil (3.000 L)",
    whatItProves: "Si mantiene su eficacia después de filtrar, por ejemplo, 3.000 litros.",
    labEvidence:
      "Evaluado en tres puntos continuos de su vida útil (150 L, 1.000 L y 3.000 L), manteniendo un 95 % de reducción de cloro hasta alcanzar el máximo de 3.000 litros por cartucho (150 botellones de 20 L), con regeneración cada 300–500 L y sistema de Auto-Indicación cuando llega la hora del recambio.",
    metricBadge: "Hasta 3.000 L (150 Botellones)",
    beforeState: "Filtros comunes que pierden eficacia a los pocos cientos de litros",
    afterState: "95 % de eficacia sostenida hasta los 3.000 L con auto-aviso de cambio",
    referenceDoc: "Curva de Vida Útil Geyser Euro · 150 L / 1.000 L / 3.000 L",
    referenceLinks: [
      {
        org: "Geyser International",
        label: "Documentación Oficial Geyser Water Filters (3.000 L)",
        href: "https://geyser.com/",
      },
      {
        org: "Mercado Libre Colombia",
        label: "Ficha Pública Verificada Geyser Euro en Colombia",
        href: "https://www.mercadolibre.com.co/filtro-purificador-de-agua-para-llave-de-cocina--geyser/up/MCOU2436395688",
      },
    ],
  },
  {
    id: "comparativo-laboratorio",
    code: "ESTUDIO 05",
    name: "Estudio comparativo de laboratorio",
    shortTab: "05 · Comparativo Antes vs. Después",
    whatItProves: "Diferencias entre agua de entrada y agua filtrada.",
    labEvidence:
      "Como se aprecia en el video de prueba en vivo a la izquierda y en la comparativa práctica de uso (EL PAÍS Escaparate, abril 2026), el agua amarilla con óxido, barro y cloro que entra desde la tubería sale 100 % cristalina, inodora y con sabor fresco al girar la palanca desviadora.",
    metricBadge: "De Agua Amarilla a 100 % Cristalina",
    beforeState: "Agua de entrada turbia/amarilla con sabor y olor a cloro",
    afterState: "Agua de salida 100 % transparente, fresca y lista para beber o cocinar",
    referenceDoc: "Prueba Visual Antes/Después & Comparativa Doméstica 2026",
    referenceLinks: [
      {
        org: "EL PAÍS Escaparate",
        label: "EL PAÍS Escaparate — Comparativas Independientes de Hogar",
        href: "https://elpais.com/escaparate/",
      },
      {
        org: "OMS / WHO",
        label: "OMS — Parámetros de Calidad y Claridad del Agua Potable",
        href: "https://www.who.int/es/news-room/fact-sheets/detail/drinking-water",
      },
    ],
  },
  {
    id: "certificacion-nsf-ansi",
    code: "ESTUDIO 06",
    name: "Certificación NSF/ANSI y Estándares",
    shortTab: "06 · Estándares NSF/ANSI & Seguridad",
    whatItProves: "Verificación de requisitos específicos de seguridad y rendimiento, según la norma aplicable.",
    labEvidence:
      "Construido en aleación cromada de grado alimenticio 100 % libre de BPA, probado hidrostáticamente hasta 7 atmósferas de presión y alineado con los parámetros internacionales de reducción estética de cloro, sabor y olor (referencia NSF/ANSI 42) y conformidad sanitaria europea/euroasiática.",
    metricBadge: "Grado Alimenticio · Libre de BPA",
    beforeState: "Envases plásticos expuestos al sol y calor durante el transporte",
    afterState: "Cuerpo metálico grado alimenticio verificado hasta 7 Atm sin fugas",
    referenceDoc: "Parámetros de Reducción Estética (Ref. NSF/ANSI 42) & Conformidad Geyser",
    referenceLinks: [
      {
        org: "NSF International",
        label: "NSF International — Estándares NSF/ANSI 42 y 53 de Filtración",
        href: "https://www.nsf.org/consumer-resources/articles/standards-water-treatment-systems",
      },
      {
        org: "US EPA",
        label: "EPA — Normativa y Seguridad en Tratamiento de Agua Potable",
        href: "https://www.epa.gov/ground-water-and-drinking-water",
      },
    ],
  },
];

function shouldSaveData(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

/**
 * Sección 03 — Video de Marca (`/video/Man_filtering_tap_water_1080p_20261027212155.mp4`).
 * Conecta el diseño arquitectónico en cocina con la pureza instantánea de Quavite.
 */
export function BrandFilmSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoProgressRef = useRef<HTMLSpanElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [activeStudyIdx, setActiveStudyIdx] = useState(0);
  const userPausedRef = useRef(false);
  const inViewRef = useRef(false);
  const preloadedRef = useRef(false);
  const activeStudy = LAB_STUDIES[activeStudyIdx] ?? LAB_STUDIES[0]!;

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
          const { isDesktop, isTablet } = context.conditions as {
            isDesktop: boolean;
            isTablet: boolean;
            isMobile: boolean;
          };
          const q = gsap.utils.selector(sectionRef);

          gsap.fromTo(
            q("[data-video-heading]"),
            { yPercent: 108, opacity: 0 },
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

          if (!frameRef.current) return;

          // GPU-only animation: transform (scale, translate3d) and opacity only — zero width/borderRadius layout reflows
          if (isDesktop || isTablet) {
            gsap.fromTo(
              frameRef.current,
              {
                scale: isDesktop ? 0.92 : 0.96,
                y: 20,
                opacity: 0.72,
              },
              {
                scale: 1,
                y: 0,
                opacity: 1,
                ease: EASE.soft,
                scrollTrigger: {
                  trigger: frameRef.current,
                  start: "top 88%",
                  end: "top 22%",
                  scrub: 0.3,
                },
              },
            );
          }
        },
      );

      return () => mm.revert();
    },
    { scope: sectionRef },
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Garantiza autoplay 100% compatible con iOS Safari, iPadOS y Android Chrome
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.setAttribute("webkit-playsinline", "");

    const reduce = prefersReducedMotion() || shouldSaveData();
    let rafId = 0;

    const updateProgress = () => {
      if (video && video.currentTime > 0) {
        setIsVideoReady(true);
      }
      if (video && videoProgressRef.current && video.duration > 0) {
        const ratio = Math.min(1, Math.max(0, video.currentTime / video.duration));
        videoProgressRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
      if (video && !video.paused) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    const markReady = () => setIsVideoReady(true);

    const onPlay = () => {
      setIsPlaying(true);
      setIsVideoReady(true);
      rafId = window.requestAnimationFrame(updateProgress);
    };
    const onPause = () => {
      setIsPlaying(false);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
    const onEnded = () => {
      video.currentTime = 0;
      void video.play().catch(() => undefined);
    };

    if (video.readyState >= 1) {
      setIsVideoReady(true);
    }

    video.addEventListener("loadedmetadata", markReady);
    video.addEventListener("loadeddata", markReady);
    video.addEventListener("canplay", markReady);
    video.addEventListener("playing", markReady);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("timeupdate", updateProgress);
    video.addEventListener("ended", onEnded);

    // 1. Pre-warm observer: inicia carga 450px antes de entrar en viewport
    const prewarmIo = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting || preloadedRef.current) return;
        preloadedRef.current = true;
        if (video.preload === "none") {
          video.preload = reduce ? "metadata" : "auto";
          if (video.readyState === 0) {
            video.load();
          }
        }
        prewarmIo.disconnect();
      },
      { rootMargin: "450px 0px" },
    );

    // 2. Playback observer: reproduce en viewport y pausa fuera de vista
    const playbackIo = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const visible = entry.isIntersecting && entry.intersectionRatio >= 0.15;
        inViewRef.current = visible;

        if (visible) {
          if (!preloadedRef.current) {
            preloadedRef.current = true;
            video.preload = "auto";
          }
          if (!reduce && !userPausedRef.current && !document.hidden) {
            video.play().catch(() => {
              setIsPlaying(false);
            });
          }
        } else if (!video.paused) {
          video.pause();
        }
      },
      { threshold: [0, 0.15, 0.5] },
    );

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (!video.paused) video.pause();
      } else if (inViewRef.current && !reduce && !userPausedRef.current) {
        video.play().catch(() => undefined);
      }
    };

    prewarmIo.observe(video);
    playbackIo.observe(video);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      video.removeEventListener("loadedmetadata", markReady);
      video.removeEventListener("loadeddata", markReady);
      video.removeEventListener("canplay", markReady);
      video.removeEventListener("playing", markReady);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("timeupdate", updateProgress);
      video.removeEventListener("ended", onEnded);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      prewarmIo.disconnect();
      playbackIo.disconnect();
    };
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      userPausedRef.current = false;
      if (video.preload === "none") {
        video.preload = "auto";
      }
      void video.play().catch(() => undefined);
    } else {
      userPausedRef.current = true;
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.defaultMuted = nextMuted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  return (
    <section
      ref={sectionRef}
      id="brand-film"
      aria-labelledby="video-section-title"
      className="grain relative w-full max-w-full overflow-hidden bg-char py-16 text-bone sm:py-24 md:py-32"
    >
      {/* Ancla directa desde el menú principal: "Estudios de Laboratorio" */}
      <div id="estudios-laboratorio" className="scroll-mt-24" />

      <div className="container-x">
        {/* Cabecera Científica de Alto Impacto */}
        <div className="mx-auto max-w-4xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-950/80 px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 shadow-sm">
            <VerifiedBadgeIcon size={14} className="text-amber-300" />
            <span>Estudios de Eficacia de Filtración y Reducción de Contaminantes</span>
          </span>

          <h2
            id="video-section-title"
            className="display-l mx-auto mt-3.5 max-w-[22ch] text-bone sm:mt-4"
          >
            <span className="block overflow-hidden pb-1">
              <span data-video-heading className="block">
                Evidencia de Laboratorio y
              </span>
            </span>
            <span className="block overflow-hidden pb-1 text-emerald-300">
              <span data-video-heading className="block">
                Prueba de Filtración en Vivo.
              </span>
            </span>
          </h2>

          <p className="lede mx-auto mt-3 max-w-3xl text-bone/80 sm:mt-4">
            Estudio de eficacia de filtración y reducción de contaminantes, realizado mediante ensayos de laboratorio independientes. <strong>Sirve y aplica para todo tipo de filtro y grifo de cocina</strong>, con pruebas verificadas sobre el sistema <strong>Geyser Euro (Ref. 61005)</strong> y cartucho <strong>Aragon (Ref. 30050)</strong>.
          </p>
        </div>

        {/* Diseño Ingenioso en 2 Columnas: Video 2 con Telemetría de Laboratorio (Izquierda) + Matriz Interactiva de 6 Estudios (Derecha) */}
        <div className="mt-10 grid items-start gap-8 lg:mt-14 lg:grid-cols-12 lg:gap-10">
          {/* Columna Izquierda (7 cols): Segundo Video de Filtración en Vivo + Comparador Visual Antes/Después */}
          <div className="space-y-5 lg:col-span-7">
            <div
              ref={frameRef}
              className="group relative mx-auto aspect-[4/3] w-full max-w-full overflow-hidden rounded-3xl border-2 border-emerald-400/30 bg-char-2 bg-[url('/images/brand-film-poster.webp')] bg-cover bg-center shadow-[0_0_80px_-20px_rgba(16,185,129,0.38)] will-change-[transform,opacity] sm:aspect-[16/10]"
            >
              <video
                ref={videoRef}
                poster="/images/brand-film-poster.webp"
                preload="none"
                autoPlay
                loop
                muted
                playsInline
                disablePictureInPicture
                disableRemotePlayback
                onClick={togglePlay}
                aria-label="Video 2: Prueba real filtrando agua amarilla y turbia del grifo hasta dejarla 100% cristalina"
                className={`h-full w-full cursor-pointer object-cover transition-opacity duration-500 ${
                  isVideoReady ? "opacity-100" : "opacity-0"
                }`}
              >
                <source src={MAN_FILTERING_VIDEO_SRC} type="video/mp4" />
                <source src={MAN_FILTERING_VIDEO_ALIAS} type="video/mp4" />
              </video>

              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-char/85 via-char/30 to-transparent"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-char/95 via-char/45 to-transparent"
              />

              {/* HUD Superior de Laboratorio Sincronizado con el Estudio Activo */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3.5 sm:p-5">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-char/85 px-3 py-1 backdrop-blur-md">
                  <span className="size-2 animate-pulse rounded-full bg-emerald-400" aria-hidden />
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300 sm:text-[11px]">
                    {activeStudy.code} · {activeStudy.name}
                  </span>
                </div>
                <span className="rounded-full border border-amber-400/40 bg-char/85 px-3 py-1 font-mono text-[10px] font-extrabold text-amber-300 backdrop-blur-md sm:text-[11px]">
                  {activeStudy.metricBadge}
                </span>
              </div>

              {/* Controles personalizados + Barra de progreso */}
              <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2.5 p-3.5 sm:gap-3 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? "Pausar video" : "Reproducir video"}
                      className="inline-flex h-10 items-center gap-2 rounded-full border border-bone/25 bg-char/85 px-4 text-xs font-bold tracking-wide text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char"
                    >
                      {isPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
                      <span>{isPlaying ? "Pausar Prueba" : "Ver Prueba de Laboratorio"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted ? "Activar audio del video" : "Silenciar audio del video"}
                      className="grid size-10 place-items-center rounded-full border border-bone/25 bg-char/85 text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char"
                    >
                      {isMuted ? <SoundOffIcon size={16} /> : <SoundOnIcon size={16} />}
                    </button>
                  </div>

                  <p className="font-mono text-[11px] font-semibold text-emerald-300">
                    Geyser Euro 61005 · Caudal hasta 0,5 L/min
                  </p>
                </div>

                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-bone/20">
                  <span
                    ref={videoProgressRef}
                    className="block h-full w-full origin-left scale-x-0 bg-gradient-to-r from-amber-400 to-emerald-400 transition-none will-change-transform"
                  />
                </div>
              </div>
            </div>

            {/* Tarjeta de Contraste de Laboratorio: Agua de Entrada vs. Agua Filtrada del Estudio Seleccionado */}
            <div className="rounded-3xl border border-white/15 bg-white/5 p-5 backdrop-blur-md sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">
                    {activeStudy.code} · {activeStudy.referenceDoc}
                  </span>
                  <h3 className="mt-0.5 text-base font-extrabold text-white sm:text-lg">
                    {activeStudy.name}
                  </h3>
                </div>
                <span className="rounded-full bg-emerald-500/20 px-3 py-1 font-mono text-xs font-bold text-emerald-300">
                  {activeStudy.metricBadge}
                </span>
              </div>

              <p className="mt-3 text-xs font-semibold text-amber-200 sm:text-sm">
                ¿Qué demuestra este estudio?{" "}
                <span className="font-normal text-bone/90">{activeStudy.whatItProves}</span>
              </p>

              <p className="mt-2 text-xs leading-relaxed text-bone/80 sm:text-sm">
                {activeStudy.labEvidence}
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-red-400/25 bg-red-950/30 p-3.5">
                  <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-red-300">
                    ✕ Antes de Filtrar (Agua de Entrada)
                  </span>
                  <p className="mt-1 text-xs font-medium text-bone/90">
                    {activeStudy.beforeState}
                  </p>
                </div>
                <div className="rounded-2xl border border-emerald-400/35 bg-emerald-950/45 p-3.5">
                  <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    ✓ Después de Filtrar (Geyser Euro + Aragon)
                  </span>
                  <p className="mt-1 text-xs font-semibold text-white">
                    {activeStudy.afterState}
                  </p>
                </div>
              </div>

              {/* Enlaces Oficiales de Referencia Verificables del Estudio Seleccionado */}
              <div className="mt-4 border-t border-white/10 pt-3.5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  🔗 Fuentes y Enlaces Oficiales de Referencia (Verificación Externa):
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {activeStudy.referenceLinks.map((refLink) => (
                    <a
                      key={refLink.href + refLink.label}
                      href={refLink.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-950/70 px-3 py-1.5 text-xs font-bold text-emerald-200 transition-colors hover:border-amber-300 hover:bg-emerald-900 hover:text-white"
                    >
                      <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-300">
                        {refLink.org}
                      </span>
                      <span>{refLink.label}</span>
                      <span aria-hidden>↗</span>
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Columna Derecha (5 cols): Matriz Interactiva de los 6 Estudios de Laboratorio ("Nombre del estudio" -> "Qué demuestra") */}
          <div className="rounded-3xl border border-white/15 bg-white/5 p-5 backdrop-blur-md sm:p-6 lg:col-span-5">
            <div className="border-b border-white/10 pb-3.5">
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                Guía de Estudios de Laboratorio · Selecciona para Inspeccionar
              </p>
              <h3 className="mt-1 text-base font-extrabold text-white sm:text-lg">
                ¿Qué demuestra cada tipo de estudio sobre el filtro?
              </h3>
              <p className="mt-1 text-xs text-bone/75">
                Haz clic en cualquiera de los 6 estudios para ver su definición técnica y el resultado verificado en el Geyser Euro 61005:
              </p>
            </div>

            <div className="mt-4 space-y-2.5" role="tablist" aria-label="Tipos de estudios de filtración">
              {LAB_STUDIES.map((study, idx) => {
                const isSelected = idx === activeStudyIdx;
                return (
                  <button
                    key={study.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveStudyIdx(idx)}
                    className={cn(
                      "w-full rounded-2xl border p-3.5 text-left transition-all",
                      isSelected
                        ? "border-amber-400 bg-gradient-to-r from-emerald-950 via-emerald-900/90 to-emerald-950 text-white shadow-md ring-1 ring-amber-400/40"
                        : "border-white/10 bg-char/65 text-bone/85 hover:border-emerald-400/40 hover:bg-white/10",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                        {study.code}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                          isSelected
                            ? "bg-amber-400 text-slate-950"
                            : "bg-white/10 text-emerald-300",
                        )}
                      >
                        <CheckIcon size={11} />
                        <span>{study.metricBadge}</span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-extrabold text-white sm:text-sm">
                      {study.name}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-bone/80">
                      <strong className="text-emerald-300">Qué demuestra:</strong>{" "}
                      {study.whatItProves}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {study.referenceLinks.map((rl) => (
                        <a
                          key={rl.href + rl.org}
                          href={rl.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/35 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300 hover:border-amber-300 hover:text-white"
                        >
                          <span>🔗 {rl.org}</span>
                          <span aria-hidden>↗</span>
                        </a>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-col gap-2.5 border-t border-white/10 pt-4">
              <Link
                href="/products/quavite-chrome-pro"
                className="btn btn-light arrow-link w-full justify-center text-xs font-extrabold"
              >
                Ver filtro Geyser Euro ($303.999 COP) <ArrowRight />
              </Link>
              <Link
                href="/#estudios-geyser-euro"
                className="btn btn-ghost-light w-full justify-center text-xs"
              >
                Ver tablas de Bacterias, Cloro y Calculadora de Ahorro
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
