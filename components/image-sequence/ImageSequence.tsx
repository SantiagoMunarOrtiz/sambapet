"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  AdaptiveFrameGovernor,
  detectMobilePerformanceProfile,
  drawCover,
  focalAt,
  paddedFrames,
  refinementOrder,
  type FrameSource,
} from "./frames";
import { useSambaPetExperience } from "@/components/storefront/SambaPetExperienceProvider";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, useGSAP } from "@/lib/animation/gsap";
import { cn } from "@/lib/utils";
import { site } from "@/lib/utils/site";

type StoryBeat = {
  index: string;
  label: string;
  headline: string;
  body: string;
  range: [number, number];
  positionClass: string;
};

const STORY_BEATS: StoryBeat[] = [
  {
    index: "01",
    label: "BIENESTAR Y ALEGRÍA CANINA",
    headline: "Hecho para el momento favorito de tu perro.",
    body: "En Samba Pet desarrollamos snacks 100 % naturales libres de carnaza, galletas de hígado horneadas y alimento seco balanceado para su vitalidad diaria.",
    range: [0.16, 0.35],
    positionClass: "inset-x-[18px] bottom-14 md:inset-x-auto md:bottom-20 md:left-[var(--gutter)]",
  },
  {
    index: "02",
    label: "PLANTA INDUSTRIAL PROPIA",
    headline: "Ingredientes reales de grado alimenticio.",
    body: "Dosificamos, deshidratamos y horneamos con hígado seleccionado y proteína cárnica real bajo control estricto de lote e inocuidad.",
    range: [0.38, 0.57],
    positionClass: "inset-x-[18px] bottom-14 md:inset-x-auto md:bottom-20 md:left-[var(--gutter)]",
  },
  {
    index: "03",
    label: "CIERRE HERMÉTICO DOBLE RIEL",
    headline: "Frescura, aroma y crocancia en cada bolsa.",
    body: "Cada empaque Doypack protege los nutrientes de la humedad y conserva intacto el sabor 100 % natural sin conservantes ni colorantes.",
    range: [0.6, 0.78],
    positionClass: "inset-x-[18px] bottom-14 md:inset-x-auto md:bottom-auto md:top-28 md:right-[var(--gutter)]",
  },
  {
    index: "04",
    label: "VENTA AL DETAL Y POR VOLUMEN",
    headline: "Por unidad para tu perro o por caja para tu comercio.",
    body: "Pide desde una bolsa con envío nacional o cotiza por cajas mayoristas para tu veterinaria, pet shop o distribuidora.",
    range: [0.81, 0.99],
    positionClass: "inset-x-[18px] bottom-14 md:inset-x-auto md:bottom-auto md:top-28 md:left-[var(--gutter)]",
  },
];

const FOCAL_POINTS: Array<[number, number]> = [
  [0.0, 0.52],
  [0.25, 0.5],
  [0.5, 0.5],
  [0.75, 0.5],
  [1.0, 0.5],
];

const DESKTOP_SOURCE = paddedFrames("/sequence/desktop", 216);
const MOBILE_SOURCE = paddedFrames("/sequence/mobile", 108);

/**
 * 1ª Secuencia Inicial Animada Oficial de SAMBA PET (Carpeta public/sequence/ — 216 Fotogramas del Perro Golden Retriever).
 */
export function ImageSequence() {
  const { openFoodFinder } = useSambaPetExperience();
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const posterRef = useRef<HTMLImageElement>(null);
  const heroOverlayRef = useRef<HTMLDivElement>(null);
  const topWashRef = useRef<HTMLDivElement>(null);
  const progressFillRef = useRef<HTMLSpanElement>(null);
  const frameReadoutRef = useRef<HTMLSpanElement>(null);
  const exitVeilRef = useRef<HTMLDivElement>(null);
  const beatRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [reducedMotion, setReducedMotion] = useState(false);

  const scrollToProductsCatalog = () => {
    if (typeof window === "undefined") return;
    const productsEl = document.getElementById("products");
    if (productsEl) {
      productsEl.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (sectionRef.current) {
      window.scrollTo({
        top: sectionRef.current.offsetTop + sectionRef.current.offsetHeight,
        behavior: "smooth",
      });
    }
  };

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

      const ctx2d = canvas.getContext("2d", { alpha: false, desynchronized: true });
      if (!ctx2d) return;
      ctx2d.imageSmoothingEnabled = true;
      ctx2d.imageSmoothingQuality = "medium";

      const profile = detectMobilePerformanceProfile();
      const governor = new AdaptiveFrameGovernor(profile);
      const isLite = profile.isLite;
      const source: FrameSource = isLite ? MOBILE_SOURCE : DESKTOP_SOURCE;
      const images: Array<HTMLImageElement | null> = new Array(source.count).fill(null);
      const loading = new Uint8Array(source.count);

      const introMaxFrame = Math.min(source.count - 1, profile.introMaxFrame);
      let introFrameFloat = 0;
      let lastTickTime = performance.now();
      let isAtTop = window.scrollY <= 6;
      let isInViewport = true;
      let isActivelyScrolling = false;
      let scrollIdleTimer = 0;
      let coarseKeyframesReady = false;
      let posterHidden = false;

      // Auto-Storytelling state for visitors who stay at the top without scrolling:
      // After 3.0s at scrollY == 0, automatically plays through 0..1 (all 216 frames & chapters 01..04),
      // then pauses at the Hero for 3.2s before repeating. Any scroll gesture immediately takes over.
      let topIdleElapsedSec = 0;
      let autoTourProgress = 0;
      const AUTO_TOUR_DELAY_SEC = 3.0;
      const AUTO_TOUR_DURATION_SEC = 11.5;

      let progress = 0;
      let lastDrawnIndex = -1;
      let lastDrawnW = 0;
      let lastDrawnH = 0;
      let cachedStageCssW = 0;
      let cachedStageCssH = 0;
      let cachedSectionTop = 0;
      let cachedScrollDistance = 1;
      let needsCanvasResize = true;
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

      const measureLayoutMetrics = (forceResize = false) => {
        if (disposed) return;
        const stageRect = stage.getBoundingClientRect();
        const sectionRect = section.getBoundingClientRect();
        const scrollTop = window.scrollY || window.pageYOffset || 0;

        cachedSectionTop = sectionRect.top + scrollTop;
        cachedScrollDistance = Math.max(1, sectionRect.height - stageRect.height);

        const nextCssW = Math.max(1, Math.round(stageRect.width));
        const nextCssH = Math.max(1, Math.round(stageRect.height));
        const widthChanged = Math.abs(nextCssW - cachedStageCssW) > 1;
        // Ignore small vertical changes (< 110px) on mobile caused by browser URL bar show/hide
        const heightThreshold = profile.isMobileViewport ? 110 : 2;
        const heightChanged = Math.abs(nextCssH - cachedStageCssH) > heightThreshold;

        if (forceResize || cachedStageCssW === 0 || widthChanged || heightChanged) {
          cachedStageCssW = nextCssW;
          cachedStageCssH = nextCssH;
          needsCanvasResize = true;
        }
      };

      const applyCanvasSizeIfNeeded = () => {
        if (!needsCanvasResize && canvas.width > 0 && canvas.height > 0) return;
        needsCanvasResize = false;
        const dpr = Math.min(window.devicePixelRatio || 1, governor.dprCap);
        const cssW = cachedStageCssW || window.innerWidth || 390;
        const cssH = cachedStageCssH || window.innerHeight || 780;
        const scaleRatio = Math.min(1, governor.maxCanvasWidth / Math.max(1, cssW * dpr));
        const effectiveDpr = dpr * scaleRatio;
        const targetW = Math.max(1, Math.round(cssW * effectiveDpr));
        const targetH = Math.max(1, Math.round(cssH * effectiveDpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          lastDrawnIndex = -1;
        }
      };

      const renderFrame = () => {
        rafId = 0;
        if (disposed) return;

        applyCanvasSizeIfNeeded();

        const effectiveProgress =
          isAtTop && progress < 0.005 && !reducedMotion && autoTourProgress > 0.001
            ? autoTourProgress
            : progress;

        const rawIndex =
          isAtTop && effectiveProgress < 0.005 && !reducedMotion
            ? Math.min(introMaxFrame, Math.floor(introFrameFloat))
            : Math.min(
                source.count - 1,
                Math.max(0, Math.round(effectiveProgress * (source.count - 1))),
              );

        const stride = governor.frameStride;
        const activeFrameIndex =
          stride > 1 && rawIndex > 0 && rawIndex < source.count - 1
            ? Math.min(source.count - 1, Math.round(rawIndex / stride) * stride)
            : rawIndex;

        const img = findNearestLoaded(activeFrameIndex);

        if (
          img &&
          (activeFrameIndex !== lastDrawnIndex ||
            canvas.width !== lastDrawnW ||
            canvas.height !== lastDrawnH)
        ) {
          const t0 = performance.now();
          const focalProgress = activeFrameIndex / Math.max(1, source.count - 1);
          drawCover(ctx2d, img, canvas.width, canvas.height, focalAt(FOCAL_POINTS, focalProgress));
          const drawCostMs = performance.now() - t0;

          lastDrawnIndex = activeFrameIndex;
          lastDrawnW = canvas.width;
          lastDrawnH = canvas.height;

          if (!posterHidden && posterRef.current) {
            posterHidden = true;
            posterRef.current.style.opacity = "0";
          }

          if (governor.recordDrawCost(drawCostMs)) {
            needsCanvasResize = true;
          }
        }

        if (heroOverlayRef.current) {
          const heroAlpha = Math.max(0, Math.min(1, 1 - effectiveProgress / 0.13));
          const heroY = -effectiveProgress * (profile.isMobileViewport ? 220 : 380);
          heroOverlayRef.current.style.opacity = heroAlpha.toFixed(3);
          heroOverlayRef.current.style.transform = `translate3d(0, ${heroY.toFixed(1)}px, 0)`;
          heroOverlayRef.current.style.pointerEvents = heroAlpha > 0.25 ? "auto" : "none";
        }

        if (topWashRef.current) {
          const washAlpha = Math.max(0.28, Math.min(1, 1 - effectiveProgress / 0.22));
          topWashRef.current.style.opacity = washAlpha.toFixed(3);
        }

        if (exitVeilRef.current) {
          const exitProgress =
            !isAtTop && progress > 0.88 ? (progress - 0.88) / 0.12 : 0;
          const veilOpacity = Math.max(0, Math.min(0.55, exitProgress * 0.55));
          exitVeilRef.current.style.opacity = veilOpacity.toFixed(3);
        }

        if (!profile.isMobileViewport && canvasWrap) {
          const exitProgress =
            !isAtTop && progress > 0.88 ? (progress - 0.88) / 0.12 : 0;
          const wrapScale = 1 + Math.max(0, Math.min(1, exitProgress)) * 0.03;
          canvasWrap.style.transform =
            wrapScale > 1.001 ? `scale3d(${wrapScale.toFixed(4)}, ${wrapScale.toFixed(4)}, 1)` : "none";
        }

        if (progressFillRef.current) {
          progressFillRef.current.style.transform = `scaleX(${effectiveProgress.toFixed(4)})`;
        }
        if (frameReadoutRef.current) {
          const displayFrame = Math.min(
            216,
            Math.max(1, Math.round((activeFrameIndex / Math.max(1, source.count - 1)) * 215) + 1),
          );
          frameReadoutRef.current.textContent = `${String(displayFrame).padStart(3, "0")} / 216`;
        }

        for (let i = 0; i < STORY_BEATS.length; i++) {
          const el = beatRefs.current[i];
          if (!el) continue;
          const [start, end] = STORY_BEATS[i].range;
          const fadeWindow = 0.04;
          let alpha = 0;
          let yOffset = 16;

          if (effectiveProgress >= start && effectiveProgress <= end) {
            if (effectiveProgress < start + fadeWindow) {
              const t = (effectiveProgress - start) / fadeWindow;
              alpha = t;
              yOffset = (1 - t) * 16;
            } else if (effectiveProgress > end - fadeWindow) {
              const t = (end - effectiveProgress) / fadeWindow;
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
          if (disposed || index < 0 || index >= source.count || images[index] || loading[index]) {
            resolve();
            return;
          }
          loading[index] = 1;
          const img = new window.Image();
          img.decoding = "async";
          img.src = source.url(index);
          img.onload = () => {
            if (disposed) {
              resolve();
              return;
            }
            const finalize = () => {
              if (!disposed) {
                images[index] = img;
                scheduleRender();
              }
              resolve();
            };
            if (typeof img.decode === "function") {
              img.decode().then(finalize, finalize);
            } else {
              finalize();
            }
          };
          img.onerror = () => resolve();
        });

      const stopIntroTicker = () => {
        if (introTickerId) {
          window.cancelAnimationFrame(introTickerId);
          introTickerId = 0;
        }
      };

      const tickIntro = (now: number) => {
        introTickerId = 0;
        if (disposed) return;

        isAtTop = (window.scrollY || 0) <= 6 && progress < 0.005;
        if (!isAtTop || !isInViewport || reducedMotion || document.hidden) {
          return;
        }

        const dt = Math.min(0.1, (now - lastTickTime) / 1000);
        lastTickTime = now;
        topIdleElapsedSec += dt;

        // If visitor stays at the top without scrolling for > 3.0s, automatically play through
        // the full 216-frame story & chapters 01..04 so they see the entire experience without scrolling!
        if (topIdleElapsedSec >= AUTO_TOUR_DELAY_SEC && coarseKeyframesReady) {
          const tourTime = topIdleElapsedSec - AUTO_TOUR_DELAY_SEC;
          const cycleDuration = AUTO_TOUR_DURATION_SEC + AUTO_TOUR_DELAY_SEC;
          const phaseInCycle = tourTime % cycleDuration;
          if (phaseInCycle <= AUTO_TOUR_DURATION_SEC) {
            autoTourProgress = Math.min(0.985, phaseInCycle / AUTO_TOUR_DURATION_SEC);
          } else {
            autoTourProgress = 0;
          }
          scheduleRender();
        } else {
          autoTourProgress = 0;
          const fps = profile.introFps;
          const step = governor.frameStride;
          const nextFloat = (introFrameFloat + dt * fps) % (introMaxFrame + 1);
          const candidateIdx =
            step > 1
              ? Math.min(introMaxFrame, Math.round(nextFloat / step) * step)
              : Math.floor(nextFloat);

          if (images[candidateIdx] || images[0]) {
            introFrameFloat = nextFloat;
            scheduleRender();
          }
        }

        introTickerId = window.requestAnimationFrame(tickIntro);
      };

      const startIntroTickerIfNeeded = () => {
        if (
          !introTickerId &&
          !disposed &&
          !reducedMotion &&
          isInViewport &&
          !document.hidden &&
          (window.scrollY || 0) <= 6 &&
          progress < 0.005
        ) {
          lastTickTime = performance.now();
          introTickerId = window.requestAnimationFrame(tickIntro);
        }
      };

      const startPreloading = async () => {
        await loadFrame(0);
        if (disposed) return;

        const stride = profile.frameStride;
        const openingFrames: number[] = [];
        for (let i = 0; i <= introMaxFrame; i += stride) {
          openingFrames.push(i);
        }
        const refined = refinementOrder(source.count, 0, stride);
        const seen = new Uint8Array(source.count);
        const queue: number[] = [];

        for (const idx of [...openingFrames, ...refined]) {
          if (!seen[idx]) {
            seen[idx] = 1;
            queue.push(idx);
          }
        }

        // Load the first 8 opening/coarse keyframes immediately so scroll is ready in < 250ms
        const urgentBatch = queue.slice(0, Math.min(8, queue.length));
        await Promise.all(urgentBatch.map((idx) => loadFrame(idx)));
        coarseKeyframesReady = true;

        let cursor = urgentBatch.length;
        const worker = async () => {
          while (!disposed && cursor < queue.length) {
            // Yield while user finger is actively scrolling on mobile so 100% of CPU/GPU goes to 60fps canvas rendering
            if (profile.isMobileViewport && isActivelyScrolling && coarseKeyframesReady) {
              await new Promise((r) => window.setTimeout(r, 95));
              continue;
            }
            // Dynamically prioritize the frame corresponding to the user's current scroll or auto-tour progress
            const activeProg =
              isAtTop && autoTourProgress > 0.001 ? autoTourProgress : progress;
            const currentScrollTarget = Math.min(
              source.count - 1,
              Math.max(0, Math.round(activeProg * (source.count - 1))),
            );
            const snappedTarget =
              stride > 1
                ? Math.min(source.count - 1, Math.round(currentScrollTarget / stride) * stride)
                : currentScrollTarget;

            if (!images[snappedTarget] && !loading[snappedTarget]) {
              await loadFrame(snappedTarget);
            } else {
              const idx = queue[cursor++];
              await loadFrame(idx);
            }

            if (profile.isMobileViewport) {
              await new Promise((r) => window.setTimeout(r, 12));
            }
          }
        };

        for (let w = 0; w < profile.preloadConcurrency; w++) {
          void worker();
        }
      };

      measureLayoutMetrics(true);
      applyCanvasSizeIfNeeded();
      void startPreloading();
      startIntroTickerIfNeeded();

      const q = gsap.utils.selector(section);
      if (!reducedMotion) {
        const entranceTl = gsap.timeline({ defaults: { ease: EASE.expo } });
        entranceTl
          .fromTo(
            q("[data-hero-mask-line]"),
            { yPercent: 110, opacity: 0 },
            { yPercent: 0, opacity: 1, duration: 0.9, stagger: 0.08 },
            0.05,
          )
          .fromTo(
            q("[data-hero-line]"),
            { opacity: 0, y: 16 },
            { opacity: 1, y: 0, duration: 0.75, ease: EASE.out, stagger: 0.06 },
            0.18,
          );
      } else {
        gsap.set(q("[data-hero-mask-line], [data-hero-line]"), {
          opacity: 1,
          y: 0,
          yPercent: 0,
        });
      }

      // Sync scroll progress directly from native sticky track (zero JS pin overhead on mobile)
      const updateProgressFromScroll = () => {
        if (disposed) return;
        const scrollY = window.scrollY || window.pageYOffset || 0;
        const rawProgress = (scrollY - cachedSectionTop) / cachedScrollDistance;
        const clamped = Math.max(0, Math.min(1, rawProgress));
        progress = clamped;
        isAtTop = scrollY <= 6 && progress < 0.005;

        if (!isAtTop) {
          topIdleElapsedSec = 0;
          autoTourProgress = 0;
          stopIntroTicker();
        } else {
          startIntroTickerIfNeeded();
        }

        isActivelyScrolling = true;
        if (scrollIdleTimer) window.clearTimeout(scrollIdleTimer);
        scrollIdleTimer = window.setTimeout(() => {
          isActivelyScrolling = false;
        }, 140);

        scheduleRender();
      };

      window.addEventListener("scroll", updateProgressFromScroll, { passive: true });

      const resizeObs =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver(() => {
              measureLayoutMetrics(false);
              updateProgressFromScroll();
            })
          : null;
      resizeObs?.observe(section);
      resizeObs?.observe(stage);

      const onOrientationChange = () => {
        measureLayoutMetrics(true);
        updateProgressFromScroll();
      };
      window.addEventListener("orientationchange", onOrientationChange, { passive: true });

      const intersectionObs =
        typeof IntersectionObserver !== "undefined"
          ? new IntersectionObserver(
              (entries) => {
                const entry = entries[0];
                if (!entry) return;
                isInViewport = entry.isIntersecting;
                if (!isInViewport) {
                  stopIntroTicker();
                } else {
                  startIntroTickerIfNeeded();
                }
              },
              { threshold: 0.01 },
            )
          : null;
      intersectionObs?.observe(section);

      const onVisibilityChange = () => {
        if (document.hidden) {
          stopIntroTicker();
        } else {
          startIntroTickerIfNeeded();
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);

      updateProgressFromScroll();

      return () => {
        disposed = true;
        if (rafId) window.cancelAnimationFrame(rafId);
        stopIntroTicker();
        if (scrollIdleTimer) window.clearTimeout(scrollIdleTimer);
        window.removeEventListener("scroll", updateProgressFromScroll);
        window.removeEventListener("orientationchange", onOrientationChange);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        resizeObs?.disconnect();
        intersectionObs?.disconnect();
      };
    },
    { scope: sectionRef, dependencies: [reducedMotion] },
  );

  return (
    <section
      ref={sectionRef}
      id="story-sequence"
      aria-labelledby="hero-title"
      className="relative h-[175svh] bg-[#192B46] text-[#FFF8F0] md:h-[245svh] lg:h-[310svh]"
    >
      <div
        ref={stageRef}
        className="sticky top-0 h-[100svh] min-h-[560px] w-full overflow-hidden bg-[#192B46]"
      >
        <div
          ref={canvasWrapRef}
          className="relative h-full w-full overflow-hidden will-change-transform"
        >
          {/* Poster LCP instantáneo para que la primera parte cargue en 0ms en móvil sin pantalla vacía */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={posterRef}
            src="/sequence/mobile/frame_001.webp?v=samba-pet"
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-200"
          />
          <canvas
            ref={canvasRef}
            aria-label="Secuencia visual de Samba Pet: perro Golden Retriever, planta industrial de nutrición canina, sellado hermético y galletas de hígado"
            role="img"
            className="block h-full w-full"
          />

          <div
            ref={topWashRef}
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(25_43_70/0.88)_0%,rgb(25_43_70/0.52)_62%,transparent_100%)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#192B46]/90 via-[#192B46]/35 to-transparent"
          />
          <div
            ref={exitVeilRef}
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[#192B46] opacity-0"
          />
        </div>

        {/* Titular Principal y CTAs sobre la secuencia de 216 fotogramas del perro */}
        <div
          ref={heroOverlayRef}
          className="container-x absolute inset-x-0 top-0 z-10 flex h-full flex-col items-center pt-[calc(var(--header-h)+clamp(0.5rem,2.5vh,2.25rem))] text-center will-change-[opacity,transform]"
        >
          <div
            data-hero-line
            className="mb-2 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#E2A856]/45 bg-[#192B46]/92 px-3.5 py-1 text-[11px] font-bold text-[#FFF8F0] shadow-md md:bg-[#192B46]/85 md:backdrop-blur-md"
          >
            <span className="relative flex size-5 items-center justify-center overflow-hidden rounded-full bg-white p-0.5">
              <Image
                src={site.logo}
                alt="Logo Samba Pet"
                width={20}
                height={20}
                className="h-full w-full object-contain"
              />
            </span>
            <span className="text-[#E2A856]">SAMBA PET S.A.S.</span>
            <span className="text-[#FFF8F0]/85">· Snacks 100 % Naturales · Libre de Carnaza</span>
          </div>

          <p data-hero-line className="eyebrow text-[#E2A856]">
            Hígados de Cerdo · Patas de Pollo · Orejas Deshidratadas · Nutrición Horneada
          </p>
          <h1 id="hero-title" className="display-xl mt-2 max-w-[16ch] text-white sm:mt-3.5">
            <span className="block overflow-hidden pb-1">
              <span data-hero-mask-line className="block will-change-transform text-white">
                Nutrición y Premios
              </span>
            </span>
            <span className="block overflow-hidden pb-1.5">
              <span data-hero-mask-line className="block will-change-transform text-[#FFF8F0]">
                Reales Para Tu Perro.
              </span>
            </span>
          </h1>
          <p data-hero-line className="lede mt-2.5 max-w-[36rem] text-[#FFF8F0]/90 sm:mt-3.5">
            Snacks 100 % naturales libres de carnaza, galletas de hígado horneadas y alimento seco balanceado elaborados en nuestra planta industrial. Compra por unidad para tu perro o por caja mayorista para tu negocio.
          </p>
          <ul
            data-hero-line
            className="mt-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-medium text-[#FFF8F0]/90"
          >
            <li>✓ 100 % Natural · Libre de carnaza, conservantes y colorantes</li>
            <li>✓ Alta palatabilidad y fácil digestión para todas las razas</li>
            <li>✓ Envío gratis pagando en línea o Pago Contra Entrega</li>
          </ul>
          <div data-hero-line className="mt-4 flex w-full flex-col gap-2 sm:mt-5 md:w-auto md:flex-row md:gap-3">
            <Link
              id="hero-cta-products"
              data-testid="hero-primary-cta"
              href="/products"
              className="btn btn-primary arrow-link w-full md:w-auto"
            >
              Ver productos <ArrowRight />
            </Link>
            <button
              type="button"
              id="hero-cta-food-finder"
              data-testid="hero-food-finder-cta"
              onClick={openFoodFinder}
              className="btn btn-ghost-light w-full bg-[#192B46]/85 md:bg-[#192B46]/65 md:backdrop-blur-md md:w-auto"
            >
              🐾 Encuentra su alimento
            </button>
          </div>

          {/* Product Peek Strip + Indicador Animado para romper el "Falso Piso" si el usuario no hace scroll */}
          <button
            type="button"
            data-hero-line
            data-testid="hero-scroll-to-products-peek"
            onClick={scrollToProductsCatalog}
            className="group mt-3.5 inline-flex max-w-full items-center gap-3 rounded-2xl border border-[#E2A856]/55 bg-[#111E33]/92 px-3.5 py-2 text-left text-xs text-[#FFF8F0] shadow-lg transition-all hover:border-[#E2A856] hover:bg-[#192B46] sm:mt-4 sm:px-4 sm:py-2.5"
          >
            <div className="flex -space-x-2 overflow-hidden">
              {[
                "/images/products/IMG_7046.webp",
                "/images/products/IMG_7057.webp",
                "/images/products/IMG_7050.webp",
              ].map((thumbUrl, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={thumbUrl}
                  src={thumbUrl}
                  alt={`Vista previa producto Samba Pet ${i + 1}`}
                  className="size-8 rounded-full border-2 border-[#192B46] bg-white object-cover"
                />
              ))}
            </div>
            <div className="min-w-0">
              <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-[#E2A856]">
                Tienda Abajo · Desde $18.900 COP
              </span>
              <span className="block truncate font-semibold text-white">
                Toca o desliza para ver los paquetes y precios
              </span>
            </div>
            <span
              aria-hidden="true"
              className="grid size-7 shrink-0 animate-bounce place-items-center rounded-full bg-[#B94417] text-xs font-bold text-white"
            >
              ↓
            </span>
          </button>
        </div>

        {/* Capítulos de la secuencia (01 -> 04) — se activan por scroll O automáticamente tras 3s */}
        <div className="pointer-events-none absolute inset-0 z-10">
          {STORY_BEATS.map((beat, idx) => (
            <div
              key={beat.index}
              ref={(el) => {
                beatRefs.current[idx] = el;
              }}
              style={{ opacity: 0 }}
              className={cn(
                "absolute mx-auto max-w-[23rem] rounded-2xl border border-white/20 bg-[#192B46]/92 p-4 text-[#FFF8F0] shadow-xl will-change-[opacity,transform] sm:max-w-[25rem] sm:p-6 md:mx-0 md:bg-[#192B46]/85 md:backdrop-blur-md",
                beat.positionClass,
              )}
            >
              <div className="flex items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs tracking-widest text-[#E2A856]">{beat.index}</span>
                  <span className="h-px w-5 bg-white/25" aria-hidden />
                  <span className="eyebrow text-[#E2A856]">{beat.label}</span>
                </div>
                <button
                  type="button"
                  onClick={scrollToProductsCatalog}
                  className="pointer-events-auto shrink-0 rounded-full bg-[#B94417] px-2.5 py-1 text-[10px] font-bold text-white shadow-xs transition-colors hover:bg-[#963510]"
                >
                  Ver precios ↓
                </button>
              </div>
              <p className="display-s mt-2 text-white sm:mt-2.5">{beat.headline}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#FFF8F0]/85 sm:mt-2 sm:text-[0.95rem]">
                &ldquo;{beat.body}&rdquo;
              </p>
            </div>
          ))}
        </div>

        {/* Barra de progreso inferior + Botón persistente para saltar al catálogo en 1 toque */}
        <div className=" absolute inset-x-0 bottom-3 z-20 sm:bottom-4">
          <div className="container-x flex items-center justify-between gap-3 text-xs text-[#FFF8F0]/85 sm:gap-6">
            <span className="eyebrow hidden md:inline">
              Recorrido Industrial y Bienestar Canino · Samba Pet
            </span>
            <div className="pointer-events-none relative h-1 flex-1 overflow-hidden rounded-full bg-white/25 sm:max-w-xs">
              <span
                ref={progressFillRef}
                className="block h-full w-full origin-left scale-x-0 bg-[#E2A856] transition-none will-change-transform"
              />
            </div>
            <button
              type="button"
              onClick={scrollToProductsCatalog}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#E2A856]/60 bg-[#111E33]/92 px-3 py-1 text-[11px] font-bold text-[#FFF8F0] shadow-md transition-colors hover:bg-[#B94417] hover:text-white"
            >
              <span>↓ Ir al catálogo</span>
              <span
                ref={frameReadoutRef}
                className="hidden font-mono text-[10px] tracking-widest text-[#E2A856] tabular-nums sm:inline"
              >
                001 / 216
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
