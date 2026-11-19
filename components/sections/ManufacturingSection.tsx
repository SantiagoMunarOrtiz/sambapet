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
    summary: "Retención de sedimentos y óxido (mayor a 5 micras)",
    detail:
      "Malla de entrada de precisión y barrera superficial que bloquean arena, herrumbre de tuberías antiguas, lodo y partículas en suspensión antes de ingresar al núcleo.",
  },
  {
    number: "02",
    title: "Laberinto Microporoso Aragon",
    summary: "Microfiltración globular y efecto Anti-Descarga",
    detail:
      "La estructura de esferas complejas del polímero patentado Aragon atrapa mecánicamente bacterias, quistes y microplásticos sin permitir que los contaminantes retenidos regresen jamás al agua.",
  },
  {
    number: "03",
    title: "Intercambio Iónico Selectivo",
    summary: "Captura molecular de metales pesados",
    detail:
      "Resinas activas de intercambio iónico neutralizan y fijan iones de plomo, mercurio, cadmio, hierro disuelto y compuestos derivados de la corrosión urbana.",
  },
  {
    number: "04",
    title: "Sorción por Carbón de Coco + Plata (Ag+)",
    summary: "Eliminación del 99.9% de cloro y compuestos orgánicos",
    detail:
      "El bloque de carbón activado de cáscara de coco elimina olores, cloro libre, pesticidas y trihalometanos, mientras la plata activa en forma metálica impide cualquier proliferación bacteriana.",
  },
  {
    number: "05",
    title: "Aragonita y Mineralización Equilibrada",
    summary: "Efecto cuasi-ablandador natural sin desmineralizar",
    detail:
      "Transforma la estructura cristalina de las sales de calcio (calcita) en aragonita biodisponible: evita la formación de sarro en cafeteras y teteras conservando los electrolitos saludables.",
  },
  {
    number: "06",
    title: "Auto-Indicación y Flujo Laminar",
    summary: "Seguridad absoluta hasta el litro 3.000 a 2 L/min",
    detail:
      "Dispensación instantánea de agua cristalina. Cuando el cartucho alcanza su capacidad de 3.000 litros, reduce automáticamente el caudal avisándote el momento exacto del recambio.",
  },
];

const VIDEO_HIGHLIGHTS = [
  { code: "01", label: "4 Mecanismos", detail: "Mecánico, iónico, sorción y aragonita" },
  { code: "02", label: "99.9% Sin Cloro", detail: "Retención certificada de metales y pesticidas" },
  { code: "03", label: "3.000 Litros", detail: "Equivale a 150 botellones de 20 litros" },
  { code: "04", label: "Instalación 3 Min", detail: "Kit de adaptadores universales incluido" },
];

/**
 * Sección 02 — Arquitectura de Filtración Multietapa con `video2.mp4` (`/video/video2.mp4`),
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

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const userPausedRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const reduce = prefersReducedMotion();
    let rafId = 0;

    const updateProgress = () => {
      if (video && videoProgressRef.current && video.duration > 0) {
        const ratio = Math.min(1, Math.max(0, video.currentTime / video.duration));
        videoProgressRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
      if (video && !video.paused) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    const onPlay = () => {
      setIsPlaying(true);
      rafId = window.requestAnimationFrame(updateProgress);
    };
    const onPause = () => {
      setIsPlaying(false);
      if (rafId) window.cancelAnimationFrame(rafId);
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("timeupdate", updateProgress);

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.2) {
          if (!reduce && !userPausedRef.current) {
            video.play().catch(() => undefined);
          }
        } else if (!video.paused) {
          video.pause();
        }
      },
      { threshold: [0, 0.2, 0.6] },
    );

    io.observe(video);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("timeupdate", updateProgress);
      io.disconnect();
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
            gsap.fromTo(
              videoCardRef.current,
              {
                scale: isDesktop ? 0.91 : 0.96,
                opacity: 0.7,
                borderRadius: isDesktop ? "36px" : "20px",
                y: isDesktop ? 36 : 20,
              },
              {
                scale: 1,
                opacity: 1,
                borderRadius: isDesktop ? "20px" : "16px",
                y: 0,
                ease: EASE.soft,
                scrollTrigger: {
                  trigger: videoStageRef.current,
                  start: "top 88%",
                  end: "top 24%",
                  scrub: 0.35,
                },
              },
            );

            gsap.fromTo(
              q("[data-mfg-pill]"),
              { opacity: 0, y: 20 },
              {
                opacity: 1,
                y: 0,
                duration: 0.7,
                stagger: 0.08,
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
              const card = step.querySelector("[data-step-card]");

              gsap.fromTo(
                step,
                { opacity: 0.25, x: isDesktop ? 28 : 10, y: 16 },
                {
                  opacity: 1,
                  x: 0,
                  y: 0,
                  duration: 0.7,
                  ease: EASE.out,
                  scrollTrigger: {
                    trigger: step,
                    start: "top 84%",
                    toggleActions: "play none none reverse",
                  },
                },
              );

              if (badge && card) {
                gsap.fromTo(
                  badge,
                  { backgroundColor: "#F4F8FB", color: "#0B1520", scale: 0.92 },
                  {
                    backgroundColor: "#0284C7",
                    color: "#F4F8FB",
                    scale: 1,
                    duration: 0.45,
                    ease: EASE.out,
                    scrollTrigger: {
                      trigger: step,
                      start: "top 70%",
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
      void video.play();
    } else {
      userPausedRef.current = true;
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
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
        {/* Encabezado Editorial */}
        <div className="grid items-end gap-6 border-b border-line pb-10 sm:gap-8 sm:pb-14 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p data-mfg-eyebrow className="eyebrow text-sage-deep">
              01 · Arquitectura de Filtración Multietapa
            </p>
            <h2 id="mfg-title" className="display-l mt-3 text-ink sm:mt-4">
              <span className="block overflow-hidden pb-1">
                <span data-mfg-heading className="block will-change-transform">
                  De la Red Pública
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-mfg-heading className="block will-change-transform">
                  A la Pureza Cristalina.
                </span>
              </span>
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p data-mfg-lede className="lede text-mute">
              Cada gota atraviesa un laberinto físico y químico dentro del cartucho Quavite Aragon — bloqueando contaminantes invisibles mediante 4 mecanismos simultáneos mientras preserva los minerales esenciales.
            </p>
          </div>
        </div>

        {/* Video 2 Cinematográfico con contenedor HUD de Lujo */}
        <div ref={videoStageRef} className="mt-10 sm:mt-14">
          <div
            ref={videoCardRef}
            className="group relative overflow-hidden rounded-2xl border border-white/15 bg-char text-bone shadow-[0_0_80px_-20px_rgba(14,165,233,0.25)] will-change-[transform,opacity,border-radius] sm:rounded-[24px]"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-char sm:aspect-video">
              <video
                ref={videoRef}
                src="/video/video2.mp4?v=quavite-2"
                poster="/images/facility.webp?v=quavite-2"
                preload="metadata"
                autoPlay
                loop
                muted={isMuted}
                playsInline
                aria-label="Video de instalación del purificador de grifo Quavite en cocina moderna"
                className="h-full w-full object-cover"
              />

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
                className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-char/90 via-char/45 to-transparent"
              />

              {/* Barra superior del video (HUD Telemetría) */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-3.5 sm:p-7">
                <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-char/70 px-3 py-1 backdrop-blur-md sm:px-3.5 sm:py-1.5">
                  <span className="size-2 animate-pulse rounded-full bg-sage" aria-hidden />
                  <span className="eyebrow text-[10px] text-bone/90 sm:text-[11px]">
                    Flujo Dual: Original y Purificado en Tiempo Real
                  </span>
                </div>
                <span className="hidden font-mono text-[11px] tracking-widest text-bone/80 sm:inline">
                  QUAVITE · LABORATORIO HIDRÁULICO
                </span>
              </div>

              {/* Controles inferiores + Barra de progreso */}
              <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-3 p-3.5 sm:gap-4 sm:p-7">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="max-w-lg">
                    <p className="eyebrow text-[10px] text-sand sm:text-[11px]">
                      Tecnología Geyser Euro & Núcleo Aragon
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-bone sm:display-s sm:mt-1">
                      Microfiltración, intercambio iónico y sorción activa a 2 L/min.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? "Pausar video de demostración" : "Reproducir video de demostración"}
                      className="inline-flex h-10 items-center gap-2 rounded-full border border-bone/25 bg-char/75 px-3.5 text-xs font-medium tracking-wide text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char sm:h-11 sm:px-4"
                    >
                      {isPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
                      <span>{isPlaying ? "Pausar" : "Reproducir"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted ? "Activar sonido" : "Silenciar video"}
                      className="grid size-10 place-items-center rounded-full border border-bone/25 bg-char/75 text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char sm:size-11"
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

            {/* 4 Pilares Hidráulicos en cuadrícula 2x2 en móvil y 4 columnas en escritorio */}
            <div className="grid grid-cols-2 divide-x divide-y divide-line-dark border-t border-line-dark bg-char-2 lg:grid-cols-4 lg:divide-y-0">
              {VIDEO_HIGHLIGHTS.map((item) => (
                <div
                  key={item.code}
                  data-mfg-pill
                  className="flex flex-col justify-between gap-1 p-4 transition-colors hover:bg-bone/[0.03] sm:p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] text-sand sm:text-xs">{item.code}</span>
                    <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-bone sm:text-sm">{item.label}</p>
                  <p className="text-[11px] leading-snug text-bone/65 sm:text-xs">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Línea de Tiempo de 6 Etapas + Imagen de Ingeniería (imagen.jpeg) */}
        <div className="mt-16 grid gap-10 sm:mt-24 sm:gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-28">
              <p className="eyebrow text-sage-deep">Ingeniería Hidráulica</p>
              <h3 className="display-m mt-2.5 text-ink sm:mt-3">
                Seis etapas de purificación molecular en un cuerpo compacto.
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-mute sm:mt-4 sm:text-base">
                Cada sistema Quavite integra filtración mecánica, polímero Aragon, intercambio iónico y plata activa para transformar el agua del grifo en agua pura de manantial.
              </p>

              <div className="relative mt-6 overflow-hidden rounded-2xl border border-line bg-bone-2 sm:mt-8">
                <div className="relative aspect-[16/10] w-full">
                  <Image
                    src="/images/imagen.jpeg"
                    alt="Despiece 3D de alta precisión del purificador Quavite Chrome Pro y su cartucho interno Aragon"
                    fill
                    sizes="(min-width: 1024px) 38vw, 100vw"
                    className="object-cover transition-transform duration-700 hover:scale-[1.03]"
                  />
                </div>
                <div className="flex items-center justify-between px-4 py-3 text-xs text-mute sm:px-5 sm:py-3.5">
                  <span className="font-medium text-ink">Núcleo Aragon + Carcasa Cromada</span>
                  <span>Capacidad: 3.000 L por cartucho</span>
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:gap-3">
                <Link href="/products" className="btn btn-primary arrow-link w-full sm:w-auto">
                  Elegir Mi Purificador <ArrowRight />
                </Link>
                <Link href="/#contact" className="btn btn-ghost w-full sm:w-auto">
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
