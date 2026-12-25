"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  drawCover,
  focalAt,
  paddedFrames,
  refinementOrder,
  shouldUseLiteSequence,
  type FrameSource,
} from "./frames";
import { useSambaPetExperience } from "@/components/storefront/SambaPetExperienceProvider";
import { ArrowRight } from "@/components/ui/Icons";
import { EASE, gsap, useGSAP } from "@/lib/animation/gsap";
import {
  calculateSambaPetBonusPrice,
  cn,
  formatCop,
  getSambaPetPromoCycleState,
} from "@/lib/utils";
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

const MOBILE_HERO_SLIDES = [
  {
    url: "/images/products/IMG_7046.webp",
    alt: "Empaque Doypack kraft SAMBA Pets Hígados Deshidratados 100 % Natural Libre de Carnaza",
    caption: "Hígados 100 % Naturales · Doypack Kraft",
  },
  {
    url: "/images/products/IMG_7047.webp",
    alt: "Empaque Doypack kraft SAMBA Pets Patas de Pollo Deshidratadas ricas en colágeno natural",
    caption: "Patas Deshidratadas · Colágeno Real",
  },
  {
    url: "/images/products/IMG_7050.webp",
    alt: "Nutrición horneada SAMBA Pets para cachorros y razas pequeñas en empaque hermético",
    caption: "Micro-croqueta Horneada 9 mm",
  },
  {
    url: "/images/products/IMG_7055.webp",
    alt: "Filetes enteros de hígado deshidratado junto a bolsa kraft SAMBA Pets",
    caption: "Proteína Cárnica Grado Alimenticio",
  },
  {
    url: "/images/products/IMG_7057.webp",
    alt: "Detalle macro de snacks deshidratados SAMBA Pets sin conservantes ni colorantes",
    caption: "Textura Crocante Sin Químicos",
  },
  {
    url: "/images/products/IMG_7051.webp",
    alt: "Empaque Doypack kraft SAMBA Pets con cierre hermético de doble riel",
    caption: "Cierre Hermético Doble Riel",
  },
  {
    url: "/images/products/IMG_7036.webp",
    alt: "Ventana frontal de inspección del empaque Doypack kraft SAMBA Pets",
    caption: "Ventana Frontal de Inspección",
  },
  {
    url: "/images/intro-images/intro-imagen.webp",
    alt: "Elaboración y sellado en planta industrial propia SAMBA PET S.A.S.",
    caption: "Planta Industrial Propia",
  },
  {
    url: "/images/slide/slide-1.webp",
    alt: "Línea oficial de snacks y nutrición canina SAMBA PET S.A.S. Colombia",
    caption: "Portafolio Oficial Samba Pet",
  },
] as const;

const FLAGSHIP_BASE_PRICE_COP = 24900;
const FLAGSHIP_HANDLE = "galletas-de-higado-samba-pet";
const FLAGSHIP_SKU = "SNK-001-UND";

/**
 * Portada Principal SAMBA PET:
 * - Móvil (< 768px, md:hidden): Marquesina nacional animada, escenario cuadrado 1:1 (1080x1080, CLS = 0)
 *   sobre #FFF8F0 con fotos reales del Doypack kraft, pestañas laterales w-5, barra Stories + controles
 *   fuera de la imagen, miniaturas numeradas 1..N, píldora de confianza, contador promocional 7d/1d
 *   con video en planta bajo demanda (/video/video-intro2.mp4) y CTAs de alta conversión.
 * - Escritorio (>= 768px, hidden md:block): Secuencia interactiva intacta de 216 fotogramas del Golden Retriever.
 */
export function ImageSequence() {
  const router = useRouter();
  const { openFoodFinder } = useSambaPetExperience();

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
  const [isDesktopViewport, setIsDesktopViewport] = useState(false);
  const [useStaticHeroFallback, setUseStaticHeroFallback] = useState(false);

  // Mobile Hero Interactive State (zero 1s intervals — zero full-page idle re-renders)
  const [mobileSlideIdx, setMobileSlideIdx] = useState(0);
  const mobileTouchStartX = useRef<number | null>(null);
  const mobileTouchStartY = useRef<number | null>(null);

  useEffect(() => {
    const mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mqDesktop = window.matchMedia("(min-width: 768px)");
    const navConn = (
      navigator as unknown as { connection?: { saveData?: boolean } }
    ).connection;
    const lowPowerHardware =
      Boolean(navConn?.saveData) ||
      (typeof navigator.hardwareConcurrency === "number" &&
        navigator.hardwareConcurrency <= 2);
    const syncMedia = () => {
      setReducedMotion(mqMotion.matches);
      setIsDesktopViewport(mqDesktop.matches);
      setUseStaticHeroFallback(mqMotion.matches || lowPowerHardware);
    };
    syncMedia();
    mqMotion.addEventListener("change", syncMedia);
    mqDesktop.addEventListener("change", syncMedia);
    return () => {
      mqMotion.removeEventListener("change", syncMedia);
      mqDesktop.removeEventListener("change", syncMedia);
    };
  }, []);

  const goMobilePrev = useCallback(() => {
    setMobileSlideIdx(
      (prev) => (prev - 1 + MOBILE_HERO_SLIDES.length) % MOBILE_HERO_SLIDES.length,
    );
  }, []);

  const goMobileNext = useCallback(() => {
    setMobileSlideIdx((prev) => (prev + 1) % MOBILE_HERO_SLIDES.length);
  }, []);

  const promoCycle = getSambaPetPromoCycleState();
  const flagshipPricing = calculateSambaPetBonusPrice({
    basePriceCop: FLAGSHIP_BASE_PRICE_COP,
    sku: FLAGSHIP_SKU,
    unitsPerPack: 1,
  });

  const handleMobilePrimaryCta = () => {
    try {
      if (promoCycle.isActive) {
        window.sessionStorage.setItem(
          "sambapet_active_coupon_v1",
          promoCycle.campaign.code,
        );
        window.dispatchEvent(
          new CustomEvent("sambapet-coupon-change", {
            detail: promoCycle.campaign.code,
          }),
        );
      }
    } catch {
      // Non-blocking storage access
    }
    router.push(`/products/${FLAGSHIP_HANDLE}`);
  };

  useGSAP(
    () => {
      if (!isDesktopViewport || useStaticHeroFallback) return;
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

      const introMaxFrame = Math.min(source.count - 1, isLite ? 28 : 56);
      let introFrameFloat = 0;
      let lastTickTime = performance.now();
      let isAtTop = window.scrollY <= 6;
      let isInViewport = true;

      let progress = 0;
      let lastDrawnIndex = -1;
      let lastDrawnW = 0;
      let lastDrawnH = 0;
      let cachedCssW = 0;
      let cachedCssH = 0;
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

      const measureStageDimensions = (force = false) => {
        if (disposed) return;
        const rect = stage.getBoundingClientRect();
        const nextW = Math.max(1, Math.round(rect.width));
        const nextH = Math.max(1, Math.round(rect.height));
        const widthChanged = Math.abs(nextW - cachedCssW) > 1;
        const heightThreshold = isLite ? 110 : 2;
        const heightChanged = Math.abs(nextH - cachedCssH) > heightThreshold;
        if (force || cachedCssW === 0 || widthChanged || heightChanged) {
          cachedCssW = nextW;
          cachedCssH = nextH;
          needsCanvasResize = true;
        }
      };

      const syncCanvasSize = () => {
        if (!needsCanvasResize && canvas.width > 0 && canvas.height > 0) return;
        needsCanvasResize = false;
        const dprCap = isLite ? 1.35 : 2;
        const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
        const cssW = cachedCssW || stage.clientWidth || window.innerWidth || 1280;
        const cssH = cachedCssH || stage.clientHeight || window.innerHeight || 820;
        const maxW = isLite ? 960 : 1920;
        const targetW = Math.min(maxW, Math.max(1, Math.round(cssW * dpr)));
        const targetH = Math.max(1, Math.round(cssH * dpr));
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

        if (heroOverlayRef.current) {
          const heroAlpha = Math.max(0, Math.min(1, 1 - progress / 0.13));
          const heroY = -progress * 380;
          heroOverlayRef.current.style.opacity = heroAlpha.toFixed(3);
          heroOverlayRef.current.style.transform = `translate3d(0, ${heroY.toFixed(1)}px, 0)`;
          heroOverlayRef.current.style.pointerEvents = heroAlpha > 0.25 ? "auto" : "none";
        }

        if (topWashRef.current) {
          const washAlpha = Math.max(0.28, Math.min(1, 1 - progress / 0.22));
          topWashRef.current.style.opacity = washAlpha.toFixed(3);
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
          if (disposed || images[index] || loading[index]) {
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
        const concurrency = isLite ? 4 : 5;
        for (let w = 0; w < concurrency; w++) {
          void worker();
        }
      };

      measureStageDimensions(true);
      void startPreloading();

      const stopIntroTicker = () => {
        if (introTickerId) {
          window.cancelAnimationFrame(introTickerId);
          introTickerId = 0;
        }
      };

      const tickIntro = (now: number) => {
        introTickerId = 0;
        if (disposed) return;
        const dt = Math.min(0.1, (now - lastTickTime) / 1000);
        lastTickTime = now;

        isAtTop = window.scrollY <= 6 && progress < 0.005;
        if (!isAtTop || !isInViewport || reducedMotion || document.hidden) {
          return;
        }

        const fps = isLite ? 18 : 24;
        const nextFrame = (introFrameFloat + dt * fps) % (introMaxFrame + 1);
        if (images[Math.floor(nextFrame)] || images[0]) {
          introFrameFloat = nextFrame;
          renderFrame();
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
          window.scrollY <= 6 &&
          progress < 0.005
        ) {
          lastTickTime = performance.now();
          introTickerId = window.requestAnimationFrame(tickIntro);
        }
      };

      startIntroTickerIfNeeded();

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

      const onResize = () => {
        measureStageDimensions(false);
        scheduleRender();
      };
      const onVisibilityChange = () => {
        if (document.hidden) {
          stopIntroTicker();
        } else {
          startIntroTickerIfNeeded();
        }
      };
      window.addEventListener("resize", onResize, { passive: true });
      document.addEventListener("visibilitychange", onVisibilityChange);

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

      const mm = gsap.matchMedia();
      mm.add(
        {
          isDesktop: "(min-width: 1024px)",
          isTablet: "(min-width: 768px) and (max-width: 1023px)",
        },
        (context) => {
          const { isDesktop } = context.conditions as {
            isDesktop: boolean;
            isTablet: boolean;
          };

          const pinDistance = isDesktop ? "+=300%" : "+=220%";
          const scrubAmount = isDesktop ? 0.35 : 0.25;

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
                if (!isAtTop) {
                  stopIntroTicker();
                } else {
                  startIntroTickerIfNeeded();
                }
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
        stopIntroTicker();
        window.removeEventListener("resize", onResize);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        intersectionObs?.disconnect();
        mm.revert();
      };
    },
    { scope: sectionRef, dependencies: [reducedMotion, isDesktopViewport, useStaticHeroFallback] },
  );

  const activeMobileSlide = MOBILE_HERO_SLIDES[mobileSlideIdx] ?? MOBILE_HERO_SLIDES[0];

  return (
    <>
      {/* =====================================================================
          PORTADA MÓVIL (< 768px, md:hidden) — RECONOCIMIENTO EN 5 SEGUNDOS Y LCP DIRECTO
         ===================================================================== */}
      <section
        aria-label="Portada móvil Samba Pet"
        data-testid="mobile-rawmind-hero"
        className="bg-[#FFF8F0] pb-20 pt-[var(--header-h)] text-[#192B46] md:hidden"
      >
        <div className="container-x pt-2.5">
          {/* 1. Fotografía Autorizada del Empaque (Dimensiones reservadas CLS = 0, altura proporcionada para que ningún botón flotante cubra acciones) */}
          <div
            onTouchStart={(e) => {
              mobileTouchStartX.current = e.touches[0]?.clientX ?? null;
              mobileTouchStartY.current = e.touches[0]?.clientY ?? null;
            }}
            onTouchEnd={(e) => {
              if (mobileTouchStartX.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? mobileTouchStartX.current;
              const endY = e.changedTouches[0]?.clientY ?? mobileTouchStartY.current ?? 0;
              const dx = endX - mobileTouchStartX.current;
              const dy = endY - (mobileTouchStartY.current ?? endY);
              mobileTouchStartX.current = null;
              mobileTouchStartY.current = null;
              if (Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(dy)) {
                if (dx < 0) goMobileNext();
                else goMobilePrev();
              }
            }}
            className="relative mx-auto aspect-[5/4] max-h-[300px] w-full overflow-hidden rounded-2xl border border-[#192B46]/12 bg-[#FFF8F0] shadow-2xs"
          >
            <div className="relative flex h-full w-full items-center justify-center bg-[#FFF8F0] p-3">
              <Image
                key={activeMobileSlide.url}
                src={activeMobileSlide.url}
                alt={activeMobileSlide.alt}
                width={800}
                height={800}
                priority={mobileSlideIdx === 0}
                fetchPriority={mobileSlideIdx === 0 ? "high" : "auto"}
                loading="eager"
                decoding={mobileSlideIdx === 0 ? "sync" : "async"}
                sizes="94vw"
                className="aspect-square h-full w-full object-contain"
              />
            </div>

            <button
              type="button"
              onClick={goMobilePrev}
              aria-label="Foto anterior del empaque Samba Pet"
              className="animate-samba-edge-pulse absolute left-0 top-1/2 z-10 flex h-12 w-6 -translate-y-1/2 items-center justify-center rounded-r-lg border-y border-r border-[#192B46]/15 bg-white/90 text-sm font-bold text-[#192B46]"
            >
              <span aria-hidden>‹</span>
            </button>
            <button
              type="button"
              onClick={goMobileNext}
              aria-label="Siguiente foto del empaque Samba Pet"
              className="animate-samba-edge-pulse absolute right-0 top-1/2 z-10 flex h-12 w-6 -translate-y-1/2 items-center justify-center rounded-l-lg border-y border-l border-[#192B46]/15 bg-white/90 text-sm font-bold text-[#192B46]"
            >
              <span aria-hidden>›</span>
            </button>
          </div>

          {/* Control compacto de galería sin descargas duplicadas de miniaturas */}
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-[#192B46]/12 bg-white px-3 py-1.5 text-xs">
            <span className="truncate font-semibold text-[#192B46]">
              {activeMobileSlide.caption}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={goMobilePrev}
                aria-label="Foto anterior"
                className="rounded-md border border-[#192B46]/15 bg-[#FFF8F0] px-2 py-0.5 font-bold text-[#192B46]"
              >
                ‹
              </button>
              <span className="font-mono text-[11px] font-bold tabular-nums text-[#273447]">
                {mobileSlideIdx + 1}/{MOBILE_HERO_SLIDES.length}
              </span>
              <button
                type="button"
                onClick={goMobileNext}
                aria-label="Siguiente foto"
                className="rounded-md border border-[#192B46]/15 bg-[#FFF8F0] px-2 py-0.5 font-bold text-[#192B46]"
              >
                ›
              </button>
            </div>
          </div>

          {/* 2. Jerarquía Clara en 5 Segundos: Alimento + Presentación + Precio en COP + Acción Principal */}
          <div className="mt-3.5 space-y-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#B94417]">
                Alimento y Premios 100 % Naturales para Perros
              </p>
              <h1 className="mt-1 font-[family-name:var(--font-display)] text-[1.42rem] font-bold leading-[1.15] tracking-[-0.02em] text-[#192B46]">
                Galletas de Hígado y Alimento Seco Horneado · Samba Pet
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[#273447]">
                Sin carnaza ni conservantes artificiales. Empaque Doypack resellable desde{" "}
                <strong>200 g</strong> hasta cajas mayoristas.
              </p>
            </div>

            <div className="flex items-baseline justify-between gap-2 rounded-2xl border border-[#192B46]/15 bg-white px-4 py-3 shadow-2xs">
              <div>
                <span className="block text-[11px] font-semibold text-[#273447]">
                  Bolsa Doypack × 200 g (~45 galletas)
                </span>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  <span
                    data-testid="mobile-hero-dominant-price"
                    className="font-[family-name:var(--font-display)] text-2xl font-extrabold tabular-nums text-[#192B46]"
                  >
                    {formatCop(flagshipPricing.finalPriceCop)}
                  </span>
                  {flagshipPricing.eligible && (
                    <span className="font-mono text-xs text-[#273447] line-through">
                      {formatCop(FLAGSHIP_BASE_PRICE_COP)}
                    </span>
                  )}
                </div>
              </div>
              {flagshipPricing.eligible && (
                <span className="shrink-0 rounded-full bg-[#FFF8F0] px-2.5 py-1 font-mono text-[11px] font-bold text-[#B94417] ring-1 ring-[#B94417]/25">
                  -{flagshipPricing.discountPercent}% · {promoCycle.campaign.code}
                </span>
              )}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                data-testid="mobile-hero-primary-cta"
                onClick={handleMobilePrimaryCta}
                className="btn btn-primary min-h-12 w-full justify-center rounded-full text-sm font-extrabold"
              >
                <span>Elegir presentación · desde {formatCop(flagshipPricing.finalPriceCop)}</span>
                <ArrowRight size={16} />
              </button>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href="#products"
                  className="flex min-h-10 items-center justify-center rounded-full border border-[#192B46]/20 bg-white px-3 py-2 text-xs font-bold text-[#192B46] transition-colors hover:border-[#B94417]"
                >
                  Ver catálogo
                </a>
                <button
                  type="button"
                  onClick={openFoodFinder}
                  className="flex min-h-10 items-center justify-center rounded-full border border-[#192B46]/20 bg-[#FFF8F0] px-3 py-2 text-xs font-bold text-[#192B46] transition-colors hover:border-[#B94417]"
                >
                  🐾 Encuentra su alimento
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          VERSIÓN ESCRITORIO (>= 768px, hidden md:block) — 216 FRAMES O ALTERNATIVA ESTÁTICA EN EQUIPOS LENTOS
         ===================================================================== */}
      <section
        ref={sectionRef}
        id="story-sequence"
        aria-labelledby="hero-title"
        className="relative hidden bg-[#192B46] text-[#FFF8F0] md:block"
      >
        <div
          ref={stageRef}
          className="relative h-[88svh] min-h-[560px] w-full overflow-hidden bg-[#192B46]"
        >
          <div
            ref={canvasWrapRef}
            className="relative h-full w-full overflow-hidden"
          >
            {useStaticHeroFallback ? (
              <Image
                src="/images/sequence-poster.webp"
                alt="Perro Golden Retriever y nutrición horneada 100 % natural Samba Pet"
                fill
                priority
                sizes="100vw"
                className="object-cover"
              />
            ) : (
              <canvas
                ref={canvasRef}
                aria-label="Secuencia visual de Samba Pet: perro Golden Retriever, planta industrial de nutrición canina, sellado hermético y galletas de hígado"
                role="img"
                className="block h-full w-full"
              />
            )}

            <div
              ref={topWashRef}
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(25_43_70/0.86)_0%,rgb(25_43_70/0.52)_62%,transparent_100%)]"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#192B46]/90 via-[#192B46]/35 to-transparent"
            />
            <div
              ref={exitVeilRef}
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[#192B46] opacity-0"
            />
          </div>

          <div
            ref={heroOverlayRef}
            className="container-x absolute inset-x-0 top-0 z-10 flex h-full flex-col items-center pt-[calc(var(--header-h)+clamp(1rem,3.5vh,2.75rem))] text-center"
          >
            <p data-hero-line className="eyebrow text-[#E2A856]">
              SAMBA PET · Alimento Seco Horneado y Galletas de Hígado 100 % Naturales
            </p>
            <h1
              id="hero-title"
              className="display-xl mt-2.5 max-w-[16ch] !text-white sm:mt-3.5"
            >
              <span className="block overflow-hidden pb-1">
                <span data-hero-mask-line className="block text-white">
                  Nutrición y Premios
                </span>
              </span>
              <span className="block overflow-hidden pb-1.5">
                <span data-hero-mask-line className="block text-[#FFF8F0]">
                  Reales Para Tu Perro.
                </span>
              </span>
            </h1>
            <p data-hero-line className="lede mt-3 max-w-[34rem] text-[#FFF8F0]/90">
              Alimento seco horneado (500 g a 10 kg) y galletas de hígado (200 g a 2,4 kg) libres de carnaza. Compra por bolsa individual o por caja mayorista en Colombia.
            </p>
            <div data-hero-line className="mt-5 flex flex-row items-center gap-3 sm:mt-6">
              <a
                id="hero-cta-products"
                data-testid="hero-primary-cta"
                href="#products"
                className="btn btn-primary arrow-link"
              >
                Ver alimentos y precios <ArrowRight />
              </a>
              <button
                type="button"
                id="hero-cta-food-finder"
                data-testid="hero-food-finder-cta"
                onClick={openFoodFinder}
                className="btn btn-ghost-light bg-[#192B46]/65 backdrop-blur-md"
              >
                🐾 Encuentra su alimento
              </button>
            </div>
          </div>

          {!useStaticHeroFallback && (
            <>
              <div className="pointer-events-none absolute inset-0 z-10">
                {STORY_BEATS.map((beat, idx) => (
                  <div
                    key={beat.index}
                    ref={(el) => {
                      beatRefs.current[idx] = el;
                    }}
                    style={{ opacity: 0 }}
                    className={cn(
                      "absolute mx-auto max-w-[23rem] rounded-2xl border border-white/20 bg-[#192B46]/85 p-4 text-[#FFF8F0] shadow-xl backdrop-blur-md sm:max-w-[25rem] sm:p-6 md:mx-0",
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

              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 sm:bottom-5">
                <div className="container-x flex items-center justify-between gap-4 text-xs text-[#FFF8F0]/85 sm:gap-6">
                  <span className="eyebrow hidden sm:inline">
                    Recorrido en Planta · Samba Pet
                  </span>
                  <div className="relative h-px flex-1 overflow-hidden bg-white/25 sm:max-w-xs">
                    <span
                      ref={progressFillRef}
                      className="block h-full w-full origin-left scale-x-0 bg-[#E2A856] transition-none"
                    />
                  </div>
                  <span ref={frameReadoutRef} className="font-mono text-[11px] tracking-widest tabular-nums">
                    001 / 216
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}
