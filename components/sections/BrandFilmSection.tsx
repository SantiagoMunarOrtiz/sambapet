"use client";

import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon, SoundOffIcon, SoundOnIcon } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";

const MAN_FILTERING_VIDEO_SRC =
  "/video/Man_filtering_tap_water_1080p_20261027212155.mp4";
const MAN_FILTERING_VIDEO_ALIAS = "/video/man-filtering-tap-water.mp4";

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
  const userPausedRef = useRef(false);
  const inViewRef = useRef(false);
  const preloadedRef = useRef(false);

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
      className="grain relative w-full max-w-full overflow-hidden bg-char py-14 text-bone sm:py-20 md:py-28"
    >
      <div className="container-x text-center">
        <p className="eyebrow text-sand">PRUEBA REAL DE PURIFICACIÓN EN VIVO</p>
        <h2
          id="video-section-title"
          className="display-l mx-auto mt-2.5 max-w-[18ch] text-bone sm:mt-4"
        >
          <span className="block overflow-hidden pb-1">
            <span data-video-heading className="block">
              FILTRA EL AGUA AMARILLA
            </span>
          </span>
          <span className="block overflow-hidden pb-1">
            <span data-video-heading className="block">
              A CRISTALINA AL INSTANTE.
            </span>
          </span>
        </h2>
        <p className="lede mx-auto mt-3 max-w-2xl text-bone/80 sm:mt-4">
          Observa cómo el purificador elimina al instante el color amarillo, óxido, barro, sedimentos y cloro de las tuberías, entregando agua 100% transparente y pura directo de tu grifo.
        </p>
      </div>

      {/* Escenario de Video GPU-Only: 100% ancho dentro de container-x, poster ligero anti-CLS y lazy preload */}
      <div className="container-x mt-8 flex justify-center md:mt-12">
        <div
          ref={frameRef}
          className="group relative mx-auto aspect-[4/3] w-full max-w-full overflow-hidden rounded-2xl border border-white/15 bg-char-2 bg-[url('/images/brand-film-poster.webp')] bg-cover bg-center shadow-[0_0_80px_-20px_rgba(14,165,233,0.28)] will-change-[transform,opacity] sm:aspect-[16/10] sm:rounded-[24px] lg:aspect-video"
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
            className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-char/75 via-char/20 to-transparent"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-char/90 via-char/35 to-transparent"
          />

          {/* HUD Superior */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-3 sm:p-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-char/75 px-3 py-1 backdrop-blur-md sm:px-3.5 sm:py-1.5">
              <span className="size-2 animate-pulse rounded-full bg-sand" aria-hidden />
              <span className="eyebrow text-[10px] text-bone/90 sm:text-[11px]">
                Prueba en Vivo · Filtra Agua Amarilla y Óxido del Grifo
              </span>
            </div>
            <span className="hidden font-mono text-[11px] tracking-widest text-bone/80 md:inline">
              ELIMINA ÓXIDO, SEDIMENTOS Y CLORO AL 99.9%
            </span>
          </div>

          {/* Controles personalizados + Barra de progreso */}
          <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2.5 p-3 sm:gap-3.5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? "Pausar video" : "Reproducir video"}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-bone/25 bg-char/80 px-4 text-xs font-medium tracking-wide text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char"
                >
                  {isPlaying ? <PauseIcon size={15} /> : <PlayIcon size={15} />}
                  <span>{isPlaying ? "Pausar" : "Ver Prueba"}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? "Activar audio del video" : "Silenciar audio del video"}
                  className="grid size-11 place-items-center rounded-full border border-bone/25 bg-char/80 text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char"
                >
                  {isMuted ? <SoundOffIcon size={17} /> : <SoundOnIcon size={17} />}
                </button>
              </div>

              <p className="eyebrow hidden text-bone/80 sm:block">
                Video 02 · De Agua Amarilla a Agua 100% Cristalina
              </p>
            </div>

            <div className="relative h-1 w-full overflow-hidden rounded-full bg-bone/20">
              <span
                ref={videoProgressRef}
                className="block h-full w-full origin-left scale-x-0 bg-sand transition-none will-change-transform"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
