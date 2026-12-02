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

        const rawIndex =
          isAtTop && progress < 0.005 && !reducedMotion
            ? Math.min(introMaxFrame, Math.floor(introFrameFloat))
            : Math.min(
                source.count - 1,
                Math.max(0, Math.round(progress * (source.count - 1))),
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
          const heroAlpha = Math.max(0, Math.min(1, 1 - progress / 0.13));
          const heroY = -progress * (profile.isMobileViewport ? 220 : 380);
          heroOverlayRef.current.style.opacity = heroAlpha.toFixed(3);
          heroOverlayRef.current.style.transform = `translate3d(0, ${heroY.toFixed(1)}px, 0)`;
          heroOverlayRef.current.style.pointerEvents = heroAlpha > 0.25 ? "auto" : "none";
        }

        if (topWashRef.current) {
          const washAlpha = Math.max(0.28, Math.min(1, 1 - progress / 0.22));
          topWashRef.current.style.opacity = washAlpha.toFixed(3);
        }

        if (exitVeilRef.current) {
          const exitProgress = progress > 0.88 ? (progress - 0.88) / 0.12 : 0;
          const veilOpacity = Math.max(0, Math.min(0.55, exitProgress * 0.55));
          exitVeilRef.current.style.opacity = veilOpacity.toFixed(3);
        }

        if (!profile.isMobileViewport && canvasWrap) {
          const exitProgress = progress > 0.88 ? (progress - 0.88) / 0.12 : 0;
          const wrapScale = 1 + Math.max(0, Math.min(1, exitProgress)) * 0.03;
          canvasWrap.style.transform =
            wrapScale > 1.001 ? `scale3d(${wrapScale.toFixed(4)}, ${wrapScale.toFixed(4)}, 1)` : "none";
        }

        if (progressFillRef.current) {
          progressFillRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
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

        const fps = profile.introFps;
        const step = governor.frameStride;
        const nextFloat = (introFrameFloat + dt * fps) % (introMaxFrame + 1);
        const candidateIdx =
          step > 1 ? Math.min(introMaxFrame, Math.round(nextFloat / step) * step) : Math.floor(nextFloat);

        if (images[candidateIdx] || images[0]) {
          introFrameFloat = nextFloat;
          scheduleRender();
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
            // Dynamically prioritize the frame corresponding to the user's current scroll progress
            const currentScrollTarget = Math.min(
              source.count - 1,
              Math.max(0, Math.round(progress * (source.count - 1))),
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
      className="relative h-[225svh] bg-[#192B46] text-[#FFF8F0] md:h-[290svh] lg:h-[360svh]"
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
          className="container-x absolute inset-x-0 top-0 z-10 flex h-full flex-col items-center pt-[calc(var(--header-h)+clamp(0.75rem,3vh,2.75rem))] text-center will-change-[opacity,transform]"
        >
          <div
            data-hero-line
            className="mb-2.5 inline-flex flex-wrap items-center justify-center gap-2.5 rounded-full border border-[#E2A856]/45 bg-[#192B46]/92 px-4 py-1.5 text-[11px] font-bold text-[#FFF8F0] shadow-md md:bg-[#192B46]/85 md:backdrop-blur-md"
          >
            <span className="relative flex size-6 items-center justify-center overflow-hidden rounded-full bg-white p-0.5">
              <Image
                src={site.logo}
                alt="Logo Samba Pet"
                width={22}
                height={22}
                className="h-full w-full object-contain"
              />
            </span>
            <span className="text-[#E2A856]">SAMBA PET S.A.S.</span>
            <span className="text-[#FFF8F0]/85">· Snacks 100 % Naturales · Libre de Carnaza</span>
          </div>

          <p data-hero-line className="eyebrow text-[#E2A856]">
            Hígados de Cerdo · Patas de Pollo · Orejas Deshidratadas · Nutrición Horneada
          </p>
          <h1 id="hero-title" className="display-xl mt-2.5 max-w-[16ch] text-white sm:mt-4">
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
          <p data-hero-line className="lede mt-3 max-w-[36rem] text-[#FFF8F0]/90 sm:mt-4">
            Snacks 100 % naturales libres de carnaza, galletas de hígado horneadas y alimento seco balanceado elaborados en nuestra planta industrial. Compra por unidad para tu perro o por caja mayorista para tu negocio.
          </p>
          <ul
            data-hero-line
            className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs font-medium text-[#FFF8F0]/90"
          >
            <li>✓ 100 % Natural · Libre de carnaza, conservantes y colorantes</li>
            <li>✓ Alta palatabilidad y fácil digestión para todas las razas</li>
            <li>✓ Envío gratis pagando en línea o Pago Contra Entrega</li>
          </ul>
          <div data-hero-line className="mt-5 flex w-full flex-col gap-2.5 sm:mt-7 md:w-auto md:flex-row md:gap-3">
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
        </div>

        {/* Capítulos de la secuencia (01 -> 04) */}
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
              <div className="flex items-center gap-2.5 sm:gap-3">
                <span className="font-mono text-xs tracking-widest text-[#E2A856]">{beat.index}</span>
                <span className="h-px w-6 bg-white/25" aria-hidden />
                <span className="eyebrow text-[#E2A856]">{beat.label}</span>
              </div>
              <p className="display-s mt-2 text-white sm:mt-2.5">{beat.headline}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#FFF8F0]/85 sm:mt-2 sm:text-[0.95rem]">
                &ldquo;{beat.body}&rdquo;
              </p>
            </div>
          ))}
        </div>

        {/* Barra de progreso inferior */}
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 sm:bottom-5">
          <div className="container-x flex items-center justify-between gap-4 text-xs text-[#FFF8F0]/85 sm:gap-6">
            <span className="eyebrow hidden sm:inline">Recorrido Industrial y Bienestar Canino · Samba Pet</span>
            <div className="relative h-px flex-1 overflow-hidden bg-white/25 sm:max-w-xs">
              <span
                ref={progressFillRef}
                className="block h-full w-full origin-left scale-x-0 bg-[#E2A856] transition-none will-change-transform"
              />
            </div>
            <span ref={frameReadoutRef} className="font-mono text-[11px] tracking-widest tabular-nums">
              001 / 216
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
