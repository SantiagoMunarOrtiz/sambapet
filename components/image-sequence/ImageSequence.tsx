"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  drawCover,
  focalAt,
  paddedFrames,
  refinementOrder,
  shouldUseLiteSequence,
  type FrameSource,
} from "./frames";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, useGSAP } from "@/lib/animation/gsap";
import { cn } from "@/lib/utils";

type StoryBeat = {
  index: string;
  label: string;
  headline: string;
  body: string;
  /** Scroll progress window [start, end] within 0..1 */
  range: [number, number];
  /** Responsive positioning: centered bottom card on mobile, corner placement on desktop */
  positionClass: string;
};

const STORY_BEATS: StoryBeat[] = [
  {
    index: "01",
    label: "COMODIDAD EN TU COCINA",
    headline: "¿Quién sube el próximo botellón?",
    body: "Con Geyser Euro (Ref. 61005), la jarra se llena directamente en la llave de tu cocina.",
    range: [0.16, 0.35],
    positionClass: "inset-x-[18px] bottom-14 md:inset-x-auto md:bottom-20 md:left-[var(--gutter)]",
  },
  {
    index: "02",
    label: "CLORO DOCUMENTADO (MANUAL P. 35)",
    headline: "¿El agua de tu llave te sabe a cloro?",
    body: "Geyser reporta reducción de cloro del 99 % a los 150 L, 95 % a los 1.000 L y 95 % a los 3.000 L (hasta 0,5 L/min).",
    range: [0.38, 0.57],
    positionClass: "inset-x-[18px] bottom-14 md:inset-x-auto md:bottom-20 md:left-[var(--gutter)]",
  },
  {
    index: "03",
    label: "USO DIARIO · PALANCA DUAL",
    headline: "Tu próximo tinto empieza en la llave.",
    body: "Gira la palanca para servir agua filtrada en tu vaso o tinto, y vuelve al chorro normal para lavar los platos.",
    range: [0.6, 0.78],
    positionClass: "inset-x-[18px] bottom-14 md:inset-x-auto md:bottom-auto md:top-28 md:right-[var(--gutter)]",
  },
  {
    index: "04",
    label: "COMPATIBILIDAD UNIVERSAL",
    headline: "Sirve para todo tipo de filtro y grifo.",
    body: "Incluye kit de adaptadores universales (M22×1, M24×1 y acoples estándar). Rinde hasta 3.000 L por cartucho Aragon 30050.",
    range: [0.81, 0.99],
    positionClass: "inset-x-[18px] bottom-14 md:inset-x-auto md:bottom-auto md:top-28 md:left-[var(--gutter)]",
  },
];

/**
 * Horizontal focal points across the 195-frame progression so narrow mobile viewports
 * keep the chrome faucet filter, exploded Aragon cartridge, and diverter valve centered.
 */
const FOCAL_POINTS: Array<[number, number]> = [
  [0.0, 0.56],
  [0.25, 0.54],
  [0.5, 0.48],
  [0.75, 0.5],
  [1.0, 0.54],
];

const DESKTOP_SOURCE = paddedFrames("/sequence/desktop", 240);
const MOBILE_SOURCE = paddedFrames("/sequence/mobile", 120);

/**
 * Secuencia Inicial Animada 3D + Hero de Quavite.
 * Muestra el despiece ingenieril del purificador Quavite Chrome Pro y su núcleo Aragon.
 */
export function ImageSequence() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const heroOverlayRef = useRef<HTMLDivElement>(null);
  const topWashRef = useRef<HTMLDivElement>(null);
  const progressFillRef = useRef<HTMLSpanElement>(null);
  const frameReadoutRef = useRef<HTMLSpanElement>(null);
  const exitVeilRef = useRef<HTMLDivElement>(null);
  const beatRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useGSAP(
    () => {
      const section = sectionRef.current;
      const stage = stageRef.current;
      const canvasWrap = canvasWrapRef.current;
      const canvas = canvasRef.current;
      if (!section || !stage || !canvasWrap || !canvas) return;

      const ctx2d = canvas.getContext("2d", { alpha: false });
      if (!ctx2d) return;

      const isLite = shouldUseLiteSequence();
      const source: FrameSource = isLite ? MOBILE_SOURCE : DESKTOP_SOURCE;
      const images: Array<HTMLImageElement | null> = new Array(source.count).fill(null);
      const loading = new Uint8Array(source.count);

      // Loop de introducción cuando la página carga en el tope (scroll == 0)
      const introMaxFrame = Math.min(source.count - 1, isLite ? 32 : 64);
      let introFrameFloat = 0;
      let lastTickTime = performance.now();
      let isAtTop = window.scrollY <= 6;

      let progress = 0;
      let lastDrawnIndex = -1;
      let lastDrawnW = 0;
      let lastDrawnH = 0;
      let rafId = 0;
      let introTickerId = 0;
      let disposed = false;

      const findNearestLoaded = (target: number): HTMLImageElement | null => {
        if (images[target]) return images[target];
        for (let delta = 1; delta < source.count; delta++) {
          const prev = target - delta;
          if (prev >= 0 && images[prev]) return images[prev];
          const next = target + delta;
          if (next < source.count && images[next]) return images[next];
        }
        return null;
      };

      const syncCanvasSize = () => {
        const dprCap = isLite ? 1.5 : 2;
        const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
        const rect = stage.getBoundingClientRect();
        const maxW = isLite ? 1080 : 1920;
        const targetW = Math.min(maxW, Math.max(1, Math.round(rect.width * dpr)));
        const targetH = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          lastDrawnIndex = -1;
        }
      };

      const renderFrame = () => {
        rafId = 0;
        if (disposed) return;

        syncCanvasSize();

        const activeFrameIndex =
          isAtTop && progress < 0.005 && !reducedMotion
            ? Math.min(introMaxFrame, Math.floor(introFrameFloat))
            : Math.min(
                source.count - 1,
                Math.max(0, Math.round(progress * (source.count - 1))),
              );

        const img = findNearestLoaded(activeFrameIndex);

        if (
          img &&
          (activeFrameIndex !== lastDrawnIndex ||
            canvas.width !== lastDrawnW ||
            canvas.height !== lastDrawnH)
        ) {
          const focalProgress = activeFrameIndex / Math.max(1, source.count - 1);
          drawCover(ctx2d, img, canvas.width, canvas.height, focalAt(FOCAL_POINTS, focalProgress));
          lastDrawnIndex = activeFrameIndex;
          lastDrawnW = canvas.width;
          lastDrawnH = canvas.height;
        }

        // Actualiza la superposición del Hero en el primer 13% del scroll
        if (heroOverlayRef.current) {
          const heroAlpha = Math.max(0, Math.min(1, 1 - progress / 0.13));
          const heroY = -progress * 380;
          heroOverlayRef.current.style.opacity = heroAlpha.toFixed(3);
          heroOverlayRef.current.style.transform = `translate3d(0, ${heroY.toFixed(1)}px, 0)`;
          heroOverlayRef.current.style.pointerEvents = heroAlpha > 0.25 ? "auto" : "none";
        }

        if (topWashRef.current) {
          const washAlpha = Math.max(0.22, Math.min(1, 1 - progress / 0.22));
          topWashRef.current.style.opacity = washAlpha.toFixed(3);
        }

        // Barra de progreso inferior y contador de fotogramas
        if (progressFillRef.current) {
          progressFillRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
        }
        if (frameReadoutRef.current) {
          const displayFrame = Math.min(
            240,
            Math.max(1, Math.round((activeFrameIndex / Math.max(1, source.count - 1)) * 239) + 1),
          );
          frameReadoutRef.current.textContent = `${String(displayFrame).padStart(3, "0")} / 240`;
        }

        // Actualiza los 4 capítulos narrativos (01 -> 04)
        for (let i = 0; i < STORY_BEATS.length; i++) {
          const el = beatRefs.current[i];
          if (!el) continue;
          const [start, end] = STORY_BEATS[i].range;
          const fadeWindow = 0.04;
          let alpha = 0;
          let yOffset = 16;

          if (progress >= start && progress <= end) {
            if (progress < start + fadeWindow) {
              const t = (progress - start) / fadeWindow;
              alpha = t;
              yOffset = (1 - t) * 16;
            } else if (progress > end - fadeWindow) {
              const t = (end - progress) / fadeWindow;
              alpha = t;
              yOffset = -(1 - t) * 12;
            } else {
              alpha = 1;
              yOffset = 0;
            }
          }

          const clampedAlpha = Math.max(0, Math.min(1, alpha));
          el.style.opacity = clampedAlpha.toFixed(3);
          el.style.transform = `translate3d(0, ${yOffset.toFixed(1)}px, 0)`;
          el.style.pointerEvents = clampedAlpha > 0.5 ? "auto" : "none";
        }
      };

      const scheduleRender = () => {
        if (!rafId && !disposed) {
          rafId = window.requestAnimationFrame(renderFrame);
        }
      };

      const loadFrame = (index: number): Promise<void> =>
        new Promise((resolve) => {
          if (disposed || images[index] || loading[index]) {
            resolve();
            return;
          }
          loading[index] = 1;
          const img = new window.Image();
          img.decoding = "async";
          img.src = source.url(index);
          img.onload = () => {
            if (!disposed) {
              images[index] = img;
              scheduleRender();
            }
            resolve();
          };
          img.onerror = () => resolve();
        });

      const startPreloading = async () => {
        await loadFrame(0);
        const openingCount = Math.min(source.count, introMaxFrame + 1);
        const fullOrder = [
          ...Array.from({ length: openingCount }, (_, i) => i),
          ...refinementOrder(source.count, 0),
        ];
        const seen = new Uint8Array(source.count);
        const queue: number[] = [];
        for (const idx of fullOrder) {
          if (!seen[idx]) {
            seen[idx] = 1;
            queue.push(idx);
          }
        }

        let cursor = 0;
        const worker = async () => {
          while (!disposed && cursor < queue.length) {
            const idx = queue[cursor++];
            await loadFrame(idx);
          }
        };
        const concurrency = isLite ? 3 : 4;
        for (let w = 0; w < concurrency; w++) {
          void worker();
        }
      };

      void startPreloading();

      const tickIntro = (now: number) => {
        if (disposed) return;
        const dt = Math.min(0.1, (now - lastTickTime) / 1000);
        lastTickTime = now;

        isAtTop = window.scrollY <= 6 && progress < 0.005;
        if (isAtTop && !reducedMotion) {
          const fps = isLite ? 14 : 24;
          const nextFrame = (introFrameFloat + dt * fps) % (introMaxFrame + 1);
          if (images[Math.floor(nextFrame)] || images[0]) {
            introFrameFloat = nextFrame;
            renderFrame();
          }
        }
        introTickerId = window.requestAnimationFrame(tickIntro);
      };

      if (!reducedMotion) {
        introTickerId = window.requestAnimationFrame(tickIntro);
      }

      const q = gsap.utils.selector(section);
      if (!reducedMotion) {
        const entranceTl = gsap.timeline({ defaults: { ease: EASE.expo } });
        entranceTl
          .fromTo(
            q("[data-hero-mask-line]"),
            { yPercent: 110, opacity: 0 },
            { yPercent: 0, opacity: 1, duration: 1.0, stagger: 0.1 },
            0.1,
          )
          .fromTo(
            q("[data-hero-line]"),
            { opacity: 0, y: 20 },
            { opacity: 1, y: 0, duration: 0.85, ease: EASE.out, stagger: 0.08 },
            0.25,
          );
      } else {
        gsap.set(q("[data-hero-mask-line], [data-hero-line]"), {
          opacity: 1,
          y: 0,
          yPercent: 0,
        });
      }

      const onResize = () => scheduleRender();
      window.addEventListener("resize", onResize, { passive: true });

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

          const pinDistance = isDesktop ? "+=340%" : isTablet ? "+=240%" : "+=175%";
          const scrubAmount = isDesktop ? 0.35 : isTablet ? 0.25 : 0.18;

          const tl = gsap.timeline({
            scrollTrigger: {
              trigger: section,
              start: "top top",
              end: pinDistance,
              pin: stage,
              scrub: scrubAmount,
              anticipatePin: 1,
              onUpdate: (self) => {
                progress = self.progress;
                isAtTop = window.scrollY <= 6 && progress < 0.005;
                scheduleRender();
              },
            },
          });

          tl.to({}, { duration: 0.88 }, 0)
            .to(
              canvasWrap,
              {
                scale: isDesktop ? 1.035 : 1.015,
                ease: "none",
                duration: 0.12,
              },
              0.88,
            )
            .to(
              exitVeilRef.current,
              {
                opacity: 0.55,
                ease: "none",
                duration: 0.12,
              },
              0.88,
            );
        },
      );

      scheduleRender();

      return () => {
        disposed = true;
        if (rafId) window.cancelAnimationFrame(rafId);
        if (introTickerId) window.cancelAnimationFrame(introTickerId);
        window.removeEventListener("resize", onResize);
        mm.revert();
      };
    },
    { scope: sectionRef, dependencies: [reducedMotion] },
  );

  return (
    <section
      ref={sectionRef}
      id="story-sequence"
      aria-labelledby="hero-title"
      className="relative bg-char text-bone"
    >
      <div ref={stageRef} className="relative h-[100svh] min-h-[580px] w-full overflow-hidden bg-char">
        <div
          ref={canvasWrapRef}
          className="relative h-full w-full overflow-hidden will-change-transform"
        >
          <canvas
            ref={canvasRef}
            aria-label="Secuencia 3D del purificador de agua VIDECOL mostrando su núcleo microporoso Aragon"
            role="img"
            className="block h-full w-full"
          />

          {/* Degradado superior en obsidiana de estudio para máxima legibilidad y contraste del cromo */}
          <div
            ref={topWashRef}
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(8_13_19/0.92)_0%,rgb(8_13_19/0.55)_65%,transparent_100%)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-char/90 via-char/35 to-transparent"
          />
          <div
            ref={exitVeilRef}
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-char opacity-0"
          />
        </div>

        {/* Titular Principal y CTAs sobre la animación */}
        <div
          ref={heroOverlayRef}
          className="container-x absolute inset-x-0 top-0 z-10 flex h-full flex-col items-center pt-[calc(var(--header-h)+clamp(0.75rem,3vh,2.75rem))] text-center will-change-[opacity,transform]"
        >
          {/* Píldora Estratégica de Reseñas y Confianza Arriba en la Portada */}
          <Link
            href="/#reviews"
            data-hero-line
            className="mb-2 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-amber-400/50 bg-char/80 px-3.5 py-1.5 text-[11px] font-bold text-bone shadow-md backdrop-blur-md transition-transform hover:scale-[1.02] hover:border-amber-300"
          >
            <span className="font-mono text-amber-300" aria-hidden>
              ★★★★★
            </span>
            <span className="font-extrabold text-white">4.8 / 5</span>
            <span className="text-bone/85">· 357 Compras Verificadas en Colombia</span>
            <span className="rounded-full bg-emerald-500/25 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
              +5 Años · Ver Opiniones ↓
            </span>
          </Link>

          <p data-hero-line className="eyebrow text-sand">
            Geyser Euro Ref. 61005 · Cartucho Aragon Ref. 30050 · Colombia
          </p>
          <h1 id="hero-title" className="display-xl mt-2.5 max-w-[15ch] text-bone sm:mt-4">
            <span className="block overflow-hidden pb-1">
              <span data-hero-mask-line className="block will-change-transform">
                ¿Otra vez se acabó
              </span>
            </span>
            <span className="block overflow-hidden pb-1.5">
              <span data-hero-mask-line className="block will-change-transform">
                el botellón?
              </span>
            </span>
          </h1>
          <p data-hero-line className="lede mt-3 max-w-[36rem] text-bone/85 sm:mt-4">
            Llena tu jarra directamente en la llave de tu cocina. El Geyser Euro filtra el agua fría del acueducto y trae un cartucho Aragon que rinde hasta 3.000 litros, según la calidad del agua y el mantenimiento.
          </p>
          <ul
            data-hero-line
            className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs font-medium text-bone/90"
          >
            <li>✓ +5 Años de Trayectoria en Colombia</li>
            <li>✓ Sirve para todo tipo de filtro y grifo (adaptadores incluidos)</li>
            <li>✓ 🛡️ 1 Mes para devolver el producto + 1 Año de garantía de fabricante</li>
          </ul>
          <div data-hero-line className="mt-5 flex w-full flex-col gap-2.5 sm:mt-7 md:w-auto md:flex-row md:gap-3">
            <Link
              id="hero-cta-products"
              href="/products/quavite-chrome-pro"
              className="btn btn-light arrow-link w-full md:w-auto"
            >
              Comprar el filtro por $303.999 COP <ArrowRight />
            </Link>
            <Link
              id="hero-cta-process"
              href="/products/quavite-chrome-pro#compatibilidad-grifo"
              className="btn btn-ghost-light w-full bg-char/55 backdrop-blur-md md:w-auto"
            >
              ¿Le sirve a mi grifo?
            </Link>
          </div>
        </div>

        {/* Capítulos de la secuencia (01 ACERO Y CROMO -> 04 AGUA VIVA AL INSTANTE) */}
        <div className="pointer-events-none absolute inset-0 z-10">
          {STORY_BEATS.map((beat, idx) => (
            <div
              key={beat.index}
              ref={(el) => {
                beatRefs.current[idx] = el;
              }}
              style={{ opacity: 0 }}
              className={cn(
                "absolute mx-auto max-w-[23rem] rounded-2xl border border-white/15 bg-char/80 p-4 text-bone shadow-[0_0_50px_-15px_rgba(14,165,233,0.28)] backdrop-blur-md will-change-[opacity,transform] sm:max-w-[25rem] sm:p-6 md:mx-0",
                beat.positionClass,
              )}
            >
              <div className="flex items-center gap-2.5 sm:gap-3">
                <span className="font-mono text-xs tracking-widest text-sand">{beat.index}</span>
                <span className="h-px w-6 bg-bone/25" aria-hidden />
                <span className="eyebrow text-sand">{beat.label}</span>
              </div>
              <p className="display-s mt-2 text-bone sm:mt-2.5">{beat.headline}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-bone/80 sm:mt-2 sm:text-[0.95rem]">
                &ldquo;{beat.body}&rdquo;
              </p>
            </div>
          ))}
        </div>

        {/* Barra de progreso inferior */}
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 sm:bottom-5">
          <div className="container-x flex items-center justify-between gap-4 text-xs text-bone/80 sm:gap-6">
            <span className="eyebrow hidden sm:inline">Despiece 3D · Purificador de Grifo VIDECOL</span>
            <div className="relative h-px flex-1 overflow-hidden bg-bone/25 sm:max-w-xs">
              <span
                ref={progressFillRef}
                className="block h-full w-full origin-left scale-x-0 bg-sand transition-none will-change-transform"
              />
            </div>
            <span ref={frameReadoutRef} className="font-mono text-[11px] tracking-widest tabular-nums">
              001 / 240
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
