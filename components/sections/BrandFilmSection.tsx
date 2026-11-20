"use client";

import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon, SoundOffIcon, SoundOnIcon } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";

/**
 * Sección 03 — Video de Marca (`/video/brand-film-1080.mp4`).
 * Conecta el diseño arquitectónico en cocina con la pureza instantánea de Quavite.
 */
export function BrandFilmSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const userPausedRef = useRef(false);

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
              duration: 0.95,
              stagger: 0.09,
              ease: EASE.expo,
              scrollTrigger: {
                trigger: sectionRef.current,
                start: "top 78%",
                once: true,
              },
            },
          );

          if (!frameRef.current) return;

          if (isDesktop || isTablet) {
            const initialWidth = isDesktop ? "76vw" : "88vw";
            const expandedWidth = "96vw";

            gsap.fromTo(
              frameRef.current,
              {
                width: initialWidth,
                scale: 0.92,
                opacity: 0.65,
                borderRadius: isDesktop ? "32px" : "22px",
              },
              {
                width: expandedWidth,
                scale: 1,
                opacity: 1,
                borderRadius: "16px",
                ease: EASE.soft,
                scrollTrigger: {
                  trigger: frameRef.current,
                  start: "top 88%",
                  end: "top 18%",
                  scrub: 0.35,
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

    const reduce = prefersReducedMotion();

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;

        if (entry.isIntersecting && entry.intersectionRatio >= 0.25) {
          if (!reduce && !userPausedRef.current) {
            video.play().catch(() => undefined);
          }
        } else if (!video.paused) {
          video.pause();
        }
      },
      { threshold: [0, 0.25, 0.6] },
    );

    io.observe(video);
    return () => io.disconnect();
  }, []);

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
      id="brand-film"
      aria-labelledby="video-section-title"
      className="grain relative w-full max-w-full overflow-hidden bg-char py-14 text-bone sm:py-20 md:py-28"
    >
      <div className="container-x text-center">
        <p className="eyebrow text-sand">EXPERIENCIA EN TU COCINA</p>
        <h2
          id="video-section-title"
          className="display-l mx-auto mt-2.5 max-w-[16ch] text-bone sm:mt-4"
        >
          <span className="block overflow-hidden pb-1">
            <span data-video-heading className="block">
              DISEÑO EUROPEO
            </span>
          </span>
          <span className="block overflow-hidden pb-1">
            <span data-video-heading className="block">
              EN TU GRIFO.
            </span>
          </span>
        </h2>
        <p className="lede mx-auto mt-3 text-bone/75 sm:mt-4">
          Cromo espejo y titanio mate con agua purificada al instante, sin jarras lentas ni garrafones plásticos.
        </p>
      </div>

      {/* Escenario de Video Expandible: 100% ancho dentro de container-x en móvil (<768px) */}
      <div className="container-x mt-8 flex justify-center md:mt-14 md:max-w-none md:px-0">
        <div
          ref={frameRef}
          className="group relative mx-auto aspect-[4/3] w-full max-w-full overflow-hidden rounded-2xl border border-white/15 bg-char-2 shadow-[0_0_80px_-20px_rgba(14,165,233,0.28)] will-change-[width,transform,opacity,border-radius] sm:aspect-video md:w-[88vw] md:max-w-[1680px]"
        >
          <video
            ref={videoRef}
            src="/video/brand-film-1080.mp4?v=quavite-original"
            poster="/images/brand-film-poster.webp?v=quavite-original"
            preload="auto"
            loop
            muted={isMuted}
            playsInline
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            aria-label="Video de uso real filtrando agua del grifo con el purificador Quavite"
            className="h-full w-full object-cover"
          />

          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-char/85 via-char/30 to-transparent"
          />

          {/* Controles personalizados */}
          <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-3 p-3.5 sm:p-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pausar video" : "Reproducir video"}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-bone/25 bg-char/75 px-3.5 text-xs font-medium tracking-wide text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char sm:h-11 sm:px-4"
              >
                {isPlaying ? <PauseIcon size={15} /> : <PlayIcon size={15} />}
                <span>{isPlaying ? "Pausar" : "Ver Video"}</span>
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? "Activar audio del video" : "Silenciar audio del video"}
                className="grid size-10 place-items-center rounded-full border border-bone/25 bg-char/75 text-bone backdrop-blur-md transition-colors hover:border-bone hover:bg-char sm:size-11"
              >
                {isMuted ? <SoundOffIcon size={17} /> : <SoundOnIcon size={17} />}
              </button>
            </div>

            <p className="eyebrow hidden text-bone/75 sm:block">
              Quavite · Purificación Hidráulica Doméstica
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
