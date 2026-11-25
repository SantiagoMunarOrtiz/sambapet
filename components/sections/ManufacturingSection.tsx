"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, PauseIcon, PlayIcon, SoundOffIcon, SoundOnIcon } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";

type ProcessStep = {
  number: string;
  title: string;
  summary: string;
  detail: string;
};

const PROCESS_STEPS: ProcessStep[] = [
  {
    number: "01",
    title: "Pre-Filtración Mecánica",
    summary: "Sedimentos y óxido > 5 micras",
    detail: "Bloquea arena, lodo y herrumbre de tuberías antes de entrar al núcleo.",
  },
  {
    number: "02",
    title: "Polímero Microporoso Aragon",
    summary: "Microfiltración Anti-Descarga",
    detail: "Atrapa bacterias y microplásticos sin permitir que regresen al agua.",
  },
  {
    number: "03",
    title: "Intercambio Iónico",
    summary: "Captura de metales pesados",
    detail: "Neutraliza plomo, mercurio, cadmio y hierro disuelto al instante.",
  },
  {
    number: "04",
    title: "Reducción de Cloro Documentada",
    summary: "99 % (150 L) · 95 % (1.000 L) · 95 % (3.000 L)",
    detail: "Secuencia reportada por Geyser en el manual oficial (pág. 35) para el modelo Euro 61005 con cartucho Aragon 30050.",
  },
  {
    number: "05",
    title: "Sirve para Todo Tipo de Filtro y Grifo",
    summary: "Adaptadores universales incluidos (M22×1 / M24×1)",
    detail: "Compatible con todo tipo de filtro y grifo de cocina gracias a su kit de adaptadores universales incluidos (montaje directo en M22 × 1 y con adaptador en M24 × 1, manual pág. 36).",
  },
  {
    number: "06",
    title: "Caudal Recomendado hasta 0,5 L/min",
    summary: "Hasta 3.000 L por cartucho (Ref. 30050)",
    detail: "Regeneración aproximada entre 300 y 500 L según el agua de entrada. Al final de su vida útil solo reemplazas el cartucho.",
  },
];

const VIDEO_HIGHLIGHTS = [
  { code: "0–3 S", label: "¿Quién pide el próximo botellón?", detail: "Olvídate del botellón vacío junto a la puerta de la cocina" },
  { code: "3–9 S", label: "Llena la jarra aquí, en la llave", detail: "Gira la palanca para servir agua filtrada y vuelve al chorro normal para lavar los platos" },
  { code: "9–15 S", label: "Geyser Euro 61005 + Aragon 30050", detail: "Kit completo con cartucho incluido (hasta 3.000 L a 0,5 L/min)" },
  { code: "BOQUILLA", label: "Rosca M22 × 1 y M24 × 1", detail: "Envíanos una foto de la punta de tu grifo por WhatsApp y revisamos compatibilidad" },
];

const GEYSER_EURO_VIDEO_SRC =
  "/video/All-Filters.Cl%20__%20Sistema%20de%20agua%20filtrada%20Geyser%20Euro.mp4";
const GEYSER_EURO_VIDEO_ALIAS = "/video/geyser-euro.mp4";

function shouldSaveData(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

/**
 * Sección 02 — Arquitectura de Filtración Multietapa con el video oficial Geyser Euro
 * (`public/video/All-Filters.Cl __ Sistema de agua filtrada Geyser Euro.mp4`),
 * despiece ingenieril (`/images/imagen.jpeg`) y Línea de Tiempo de 6 Etapas Quavite Aragon.
 */
export function ManufacturingSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const videoStageRef = useRef<HTMLDivElement>(null);
  const videoCardRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoProgressRef = useRef<HTMLSpanElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const progressLineRef = useRef<HTMLDivElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const userPausedRef = useRef(false);
  const inViewRef = useRef(false);
  const preloadedRef = useRef(false);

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

    // 1. Pre-warm observer: inicia descarga de metadata/primer fragmento 450px antes de entrar en pantalla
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

    // 2. Playback observer: reproduce automáticamente al estar en vista y pausa fuera de pantalla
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

          const headerTl = gsap.timeline({
            scrollTrigger: {
              trigger: sectionRef.current,
              start: "top 80%",
              once: true,
            },
          });

          headerTl
            .fromTo(
              q("[data-mfg-eyebrow]"),
              { opacity: 0, y: 16 },
              { opacity: 1, y: 0, duration: 0.7, ease: EASE.out },
              0,
            )
            .fromTo(
              q("[data-mfg-heading]"),
              { yPercent: 112, opacity: 0 },
              {
                yPercent: 0,
                opacity: 1,
                duration: 1.0,
                stagger: 0.1,
                ease: EASE.expo,
              },
              0.08,
            )
            .fromTo(
              q("[data-mfg-lede]"),
              { opacity: 0, y: 24 },
              { opacity: 1, y: 0, duration: 0.85, ease: EASE.out },
              0.25,
            );

          if (videoCardRef.current && videoStageRef.current) {
            // GPU-only animation: transform (scale, y) and opacity only
            gsap.fromTo(
              videoCardRef.current,
              {
                scale: isDesktop ? 0.94 : 0.98,
                opacity: 0.75,
                y: isDesktop ? 24 : 12,
              },
              {
                scale: 1,
                opacity: 1,
                y: 0,
                ease: EASE.soft,
                scrollTrigger: {
                  trigger: videoStageRef.current,
                  start: "top 88%",
                  end: "top 28%",
                  scrub: 0.3,
                },
              },
            );

            gsap.fromTo(
              q("[data-mfg-pill]"),
              { opacity: 0, y: 18 },
              {
                opacity: 1,
                y: 0,
                duration: 0.65,
                stagger: 0.07,
                ease: EASE.out,
                scrollTrigger: {
                  trigger: videoStageRef.current,
                  start: "bottom 92%",
                  once: true,
                },
              },
            );
          }

          if (timelineRef.current && progressLineRef.current) {
            gsap.fromTo(
              progressLineRef.current,
              { scaleY: 0 },
              {
                scaleY: 1,
                ease: "none",
                scrollTrigger: {
                  trigger: timelineRef.current,
                  start: "top 75%",
                  end: "bottom 58%",
                  scrub: 0.25,
                },
              },
            );

            const steps = q("[data-timeline-step]");
            steps.forEach((step) => {
              const badge = step.querySelector("[data-step-badge]");

              gsap.fromTo(
                step,
                { opacity: 0.25, x: isDesktop ? 20 : 8, y: 12 },
                {
                  opacity: 1,
                  x: 0,
                  y: 0,
                  duration: 0.6,
                  ease: EASE.out,
                  scrollTrigger: {
                    trigger: step,
                    start: "top 85%",
                    toggleActions: "play none none reverse",
                  },
                },
              );

              if (badge) {
                // GPU-only scale & opacity on badge
                gsap.fromTo(
                  badge,
                  { scale: 0.9, opacity: 0.7 },
                  {
                    scale: 1,
                    opacity: 1,
                    duration: 0.4,
                    ease: EASE.out,
                    scrollTrigger: {
                      trigger: step,
                      start: "top 72%",
                      toggleActions: "play none none reverse",
                    },
                  },
                );
              }
            });
          }
        },
      );

      return () => mm.revert();
    },
    { scope: sectionRef },
  );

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
      id="manufacturing"
      aria-labelledby="mfg-title"
      className="relative z-10 -mt-6 rounded-t-[24px] bg-bone py-16 text-ink shadow-[0_-24px_60px_rgb(8_13_19/0.35)] sm:py-24 md:-mt-10 md:rounded-t-[40px] md:py-32"
    >
      <span id="process" className="sr-only" aria-hidden />

      <div className="container-x">
        {/* Encabezado Editorial Compacto */}
        <div className="grid grid-cols-1 items-end gap-5 border-b border-line pb-8 sm:gap-8 sm:pb-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p data-mfg-eyebrow className="eyebrow text-sage-deep">
              01 · Cómo se Instala y Tecnología Multietapa
            </p>
            <h2 id="mfg-title" className="display-l mt-2.5 text-ink sm:mt-4">
              <span className="block overflow-hidden pb-1">
                <span data-mfg-heading className="block will-change-transform">
                  Instálalo Tú Mismo
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-mfg-heading className="block will-change-transform">
                  En Menos de 3 Minutos.
                </span>
              </span>
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p data-mfg-lede className="lede text-mute">
              Mira paso a paso cómo se instala el sistema Geyser Euro directamente en tu grifo sin herramientas ni plomero, activando al instante sus 6 etapas de filtración Aragon.
            </p>
          </div>
        </div>

        {/* Video 1 Cinematográfico: Guía de Instalación Paso a Paso */}
        <div ref={videoStageRef} className="mt-8 sm:mt-12">
          <div
            ref={videoCardRef}
            className="group relative overflow-hidden rounded-2xl border border-white/15 bg-char text-bone shadow-[0_0_80px_-20px_rgba(14,165,233,0.25)] will-change-[transform,opacity] sm:rounded-[24px]"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-char-2 bg-[url('/images/facility.webp')] bg-cover bg-center sm:aspect-[16/10] lg:aspect-video">
              <video
                ref={videoRef}
                poster="/images/facility.webp"
                preload="none"
                autoPlay
                loop
                muted
                playsInline
                disablePictureInPicture
                disableRemotePlayback
                onClick={togglePlay}
                aria-label="Video 1: Guía paso a paso de cómo se instala el sistema de agua filtrada Geyser Euro en el grifo"
                className={`h-full w-full cursor-pointer object-cover transition-opacity duration-500 ${
                  isVideoReady ? "opacity-100" : "opacity-0"
                }`}
              >
                <source src={GEYSER_EURO_VIDEO_SRC} type="video/mp4" />
                <source src={GEYSER_EURO_VIDEO_ALIAS} type="video/mp4" />
              </video>

              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_45%,rgb(8_13_19/0.45)_100%)]"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-char/80 via-char/25 to-transparent"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-char/90 via-char/45 to-transparent"
              />

              {/* Barra superior del video (HUD Telemetría) */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-3 sm:p-6 lg:p-7">
                <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-char/75 px-3 py-1 backdrop-blur-md sm:px-3.5 sm:py-1.5">
                  <span className="size-2 animate-pulse rounded-full bg-sage" aria-hidden />
                  <span className="eyebrow text-[10px] text-bone/90 sm:text-[11px]">
                    Guía en Video · Cómo Instalar tu Filtro Geyser Euro
                  </span>
                </div>
                <span className="hidden font-mono text-[11px] tracking-widest text-bone/80 md:inline">
                  INSTALACIÓN EN 3 MINUTOS · SIN HERRAMIENTAS
                </span>
              </div>

              {/* Controles inferiores + Barra de progreso (Hit-targets >= 44px en Mobile, Tablet y Desktop) */}
              <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2.5 p-3 sm:gap-4 sm:p-6 lg:p-7">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="max-w-lg">
                    <p className="eyebrow text-[10px] text-sand sm:text-[11px]">
                      Video 01 · Instalación Directa en tu Grifo de Cocina
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-bone sm:display-s sm:mt-1 sm:text-base">
                      Retira el aireador, enrosca el adaptador universal y conecta el purificador en minutos.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? "Pausar video de demostración" : "Reproducir video de demostración"}
                      className="inline-flex h-11 items-center gap-2 rounded-full border border-bone/25 bg-char/80 px-4 text-xs font-medium tracking-wide text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char"
                    >
                      {isPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
                      <span>{isPlaying ? "Pausar" : "Reproducir"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted ? "Activar sonido" : "Silenciar video"}
                      className="grid size-11 place-items-center rounded-full border border-bone/25 bg-char/80 text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char"
                    >
                      {isMuted ? <SoundOffIcon size={16} /> : <SoundOnIcon size={16} />}
                    </button>
                  </div>
                </div>

                <div className="relative h-1 w-full overflow-hidden rounded-full bg-bone/20">
                  <span
                    ref={videoProgressRef}
                    className="block h-full w-full origin-left scale-x-0 bg-sand transition-none will-change-transform"
                  />
                </div>
              </div>
            </div>

            {/* 4 Pilares Hidráulicos: 1 columna en móvil (<768px), 2 en tablet, 4 en escritorio */}
            <div className="grid grid-cols-1 divide-y divide-line-dark border-t border-line-dark bg-char-2 md:grid-cols-2 md:divide-x lg:grid-cols-4 lg:divide-y-0">
              {VIDEO_HIGHLIGHTS.map((item) => (
                <div
                  key={item.code}
                  data-mfg-pill
                  className="flex h-auto flex-col justify-between gap-1 p-4 transition-colors hover:bg-bone/[0.03] sm:p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] text-sand sm:text-xs">{item.code}</span>
                    <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden />
                  </div>
                  <p className="mt-0.5 text-sm font-semibold text-bone">{item.label}</p>
                  <p className="text-xs leading-snug text-bone/70">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Línea de Tiempo de 6 Etapas + Imagen de Ingeniería (imagen.jpeg) */}
        <div className="mt-12 grid grid-cols-1 gap-8 sm:mt-20 sm:gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-28">
              <p className="eyebrow text-sage-deep">Ingeniería Hidráulica</p>
              <h3 className="display-m mt-2 text-ink sm:mt-3">
                6 etapas de purificación en un cuerpo compacto.
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-mute sm:mt-3 sm:text-base">
                Polímero Aragon, intercambio iónico, carbón de coco y plata activa para beber agua pura directo del grifo.
              </p>

              <div className="relative mt-5 h-auto overflow-hidden rounded-2xl border border-line bg-bone-2 sm:mt-7">
                <div className="relative aspect-[16/10] w-full">
                  <Image
                    src="/images/imagen.jpeg"
                    alt="Despiece 3D de alta precisión del purificador de grifo VIDECOL y su cartucho interno Aragon"
                    fill
                    loading="lazy"
                    decoding="async"
                    sizes="(min-width: 1024px) 38vw, 100vw"
                    className="object-cover transition-transform duration-700 hover:scale-[1.03]"
                  />
                </div>
                <div className="flex items-center justify-between px-4 py-3 text-xs text-mute sm:px-5 sm:py-3.5">
                  <span className="font-medium text-ink">Núcleo Aragon + Carcasa Cromada</span>
                  <span>3.000 L por cartucho</span>
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-2.5 sm:mt-7 md:flex-row md:flex-wrap md:gap-3">
                <Link href="/products/quavite-chrome-pro" className="btn btn-primary arrow-link w-full md:w-auto">
                  Ver filtro Geyser Euro <ArrowRight />
                </Link>
                <Link href="/#contact" className="btn btn-ghost w-full md:w-auto">
                  Proyectos B2B / HORECA
                </Link>
              </div>
            </div>
          </div>

          <div ref={timelineRef} className="relative lg:col-span-7">
            <div
              aria-hidden
              className="absolute bottom-4 left-5 top-4 w-px bg-line sm:left-6"
            />
            <div
              ref={progressLineRef}
              aria-hidden
              className="absolute bottom-4 left-5 top-4 w-px origin-top scale-y-0 bg-sage-deep sm:left-6"
            />

            <ol className="space-y-5 sm:space-y-8">
              {PROCESS_STEPS.map((step) => (
                <li
                  key={step.number}
                  data-timeline-step
                  className="relative pl-13 sm:pl-16"
                >
                  <span
                    data-step-badge
                    aria-hidden
                    className="absolute left-0 top-1 grid size-10 place-items-center rounded-full border border-line bg-bone font-mono text-xs font-semibold text-ink shadow-xs transition-colors sm:size-12"
                  >
                    {step.number}
                  </span>

                  <div
                    data-step-card
                    className="rounded-2xl border border-line bg-bone-2/60 p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-ink/25 hover:bg-bone-2 hover:shadow-md sm:p-7"
                  >
                    <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-2">
                      <h4 className="display-s text-ink">{step.title}</h4>
                      <span className="eyebrow text-[10px] text-sage-deep sm:text-[11px]">
                        {step.summary}
                      </span>
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-mute sm:mt-3 sm:text-base">
                      {step.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
