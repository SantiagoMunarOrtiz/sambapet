"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ShopImage } from "@/lib/shopify/types";

export interface ProductImageGalleryProps {
  images: ShopImage[];
  productTitle: string;
  backgroundColor?: string;
  externalActiveImageUrl?: string | null;
}

/**
 * Phase 4 — VIDECOL Premium Interactive Product Image Gallery:
 * - Desktop: Primary large square hero stage (`object-contain`), prev/next controls,
 *   click-to-zoom fullscreen lightbox, keyboard navigation (`ArrowLeft`, `ArrowRight`, `Escape`),
 *   and interactive thumbnail rail below.
 * - Mobile: Touch swipe gestures (`onTouchStart` / `onTouchEnd`), position counter (`1 / N`),
 *   indicator dots, and responsive thumbnails without horizontal page overflow.
 * - Single-image clean mode: Hides redundant slider arrows/thumbnails when only 1 image exists.
 */
export function ProductImageGallery({
  images,
  productTitle,
  backgroundColor = "#F4F8FB",
  externalActiveImageUrl,
}: ProductImageGalleryProps) {
  const validImages: ShopImage[] =
    images.length > 0
      ? images
      : [
          {
            url: "/images/products/quavite-chrome-1.webp",
            altText: productTitle,
            width: 860,
            height: 860,
          },
        ];

  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomedInLightbox, setZoomedInLightbox] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const safeIndex = activeIndex < validImages.length ? activeIndex : 0;
  const activeImage = validImages[safeIndex] ?? validImages[0]!;
  const hasMultiple = validImages.length > 1;

  // Sync gallery when a variant with a specific image URL is selected
  useEffect(() => {
    if (!externalActiveImageUrl) return;
    const matchedIdx = validImages.findIndex((img) => img.url === externalActiveImageUrl);
    if (matchedIdx !== -1) {
      const id = window.requestAnimationFrame(() => {
        setActiveIndex(matchedIdx);
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [externalActiveImageUrl, validImages]);

  // Keep active thumbnail centered in the horizontal rail on mobile/tablet
  useEffect(() => {
    const btn = thumbRefs.current[safeIndex];
    if (!btn) return;
    try {
      btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    } catch {
      // ignore on environments without scrollIntoView options
    }
  }, [safeIndex]);

  const goPrev = useCallback(() => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev - 1 + validImages.length) % validImages.length);
    setZoomedInLightbox(false);
  }, [hasMultiple, validImages.length]);

  const goNext = useCallback(() => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev + 1) % validImages.length);
    setZoomedInLightbox(false);
  }, [hasMultiple, validImages.length]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxOpen(false);
        setZoomedInLightbox(false);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxOpen, goPrev, goNext]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || !hasMultiple) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current ?? 0;
    const deltaX = endX - touchStartXRef.current;
    const deltaY = endY - (touchStartYRef.current ?? endY);
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    // Only trigger horizontal slide if horizontal swipe is dominant
    if (Math.abs(deltaX) >= 36 && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX < 0) goNext();
      else goPrev();
    }
  };

  return (
    <div
      data-testid="product-image-gallery"
      className="w-full max-w-full select-none space-y-3"
    >
      {/* Escenario Principal Deslizante (Optimizado para Mobile, Tablet y Desktop) */}
      <div
        style={{ backgroundColor }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="group relative mx-auto aspect-square max-h-[350px] w-full overflow-hidden rounded-2xl border border-emerald-950/12 shadow-xs sm:max-h-[420px] md:max-h-[460px] lg:max-h-[560px]"
      >
        {/* Pista horizontal deslizante (Hardware-Accelerated Slide Track) */}
        <div
          style={{
            transform: `translate3d(-${safeIndex * 100}%, 0, 0)`,
          }}
          className="flex h-full w-full transition-transform duration-500 ease-[var(--ease-out-expo)] will-change-transform"
        >
          {validImages.map((img, idx) => (
            <button
              key={`slide-${img.url}-${idx}`}
              type="button"
              onClick={() => {
                setLightboxOpen(true);
                setZoomedInLightbox(false);
              }}
              aria-label={`Ampliar imagen ${idx + 1} de ${validImages.length}: ${img.altText ?? productTitle}`}
              className="relative block h-full w-full shrink-0 cursor-zoom-in p-5 sm:p-7 lg:p-8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
            >
              <Image
                src={img.url}
                alt={img.altText ?? `${productTitle} — Vista ${idx + 1}`}
                fill
                priority={idx === 0}
                sizes="(min-width: 1024px) 50vw, (min-width: 768px) 48vw, 92vw"
                className="object-contain p-2 transition-transform duration-500 ease-[var(--ease-out-quart)] group-hover:scale-[1.03]"
              />
            </button>
          ))}
        </div>

        {/* Controles Anterior / Siguiente (Compactos en móvil y tablet para no tapar el producto) */}
        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Imagen anterior"
              className="absolute left-2 top-1/2 z-10 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-emerald-950/15 bg-white/95 text-ink shadow-sm backdrop-blur-md transition-all hover:border-[#047857] hover:bg-[#047857] hover:text-white focus-visible:outline-2 focus-visible:outline-[#047857] sm:left-3 sm:size-10"
            >
              <span aria-hidden className="text-base font-bold leading-none">
                ‹
              </span>
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Siguiente imagen"
              className="absolute right-2 top-1/2 z-10 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-emerald-950/15 bg-white/95 text-ink shadow-sm backdrop-blur-md transition-all hover:border-[#047857] hover:bg-[#047857] hover:text-white focus-visible:outline-2 focus-visible:outline-[#047857] sm:right-3 sm:size-10"
            >
              <span aria-hidden className="text-base font-bold leading-none">
                ›
              </span>
            </button>
          </>
        )}

        {/* Barra Inferior del Escenario: Contador de posición + Botón Zoom */}
        <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-2 sm:inset-x-3 sm:bottom-3">
          {hasMultiple ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-950/12 bg-white/95 px-2.5 py-1 text-[11px] font-bold tabular-nums text-ink shadow-2xs backdrop-blur-md sm:px-3 sm:text-xs">
              <span>
                Vista {safeIndex + 1} / {validImages.length}
              </span>
            </span>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={() => {
              setLightboxOpen(true);
              setZoomedInLightbox(false);
            }}
            aria-label="Ver imagen en pantalla completa"
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#047857]/30 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#047857] shadow-2xs backdrop-blur-md transition-colors hover:bg-[#047857] hover:text-white focus-visible:outline-2 focus-visible:outline-[#047857] sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <span aria-hidden>🔍</span>
            <span>Ampliar</span>
          </button>
        </div>
      </div>

      {/* Selector de Vistas / Miniaturas Interactivas (Mobile, Tablet & Desktop) */}
      {hasMultiple && (
        <div className="rounded-2xl border border-emerald-950/10 bg-white p-2.5 shadow-2xs sm:p-3">
          <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-mute">
              Selecciona la vista ({safeIndex + 1} de {validImages.length}):
            </span>
            {/* Puntos indicadores táctiles */}
            <div
              className="flex items-center gap-1.5"
              role="tablist"
              aria-label="Posición de imagen"
            >
              {validImages.map((img, idx) => {
                const isCurrent = idx === safeIndex;
                return (
                  <button
                    key={`dot-${img.url}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    aria-label={`Ir a imagen ${idx + 1}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-2 rounded-full transition-all ${
                      isCurrent ? "w-6 bg-[#047857]" : "w-2 bg-emerald-950/20 hover:bg-[#047857]/50"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Riel horizontal de miniaturas con snap y centrado automático */}
          <div
            className="no-scrollbar flex snap-x snap-mandatory items-center gap-2.5 overflow-x-auto py-0.5"
            role="listbox"
            aria-label="Miniaturas de galería del producto"
          >
            {validImages.map((img, idx) => {
              const isCurrent = idx === safeIndex;
              return (
                <button
                  key={`thumb-${img.url}-${idx}`}
                  ref={(el) => {
                    thumbRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isCurrent}
                  aria-label={`Ver imagen ${idx + 1} de ${validImages.length}`}
                  onClick={() => setActiveIndex(idx)}
                  style={{ backgroundColor }}
                  className={`relative aspect-square size-16 shrink-0 snap-center overflow-hidden rounded-xl border-2 transition-all sm:size-18 lg:size-20 focus-visible:outline-2 focus-visible:outline-[#047857] ${
                    isCurrent
                      ? "border-[#047857] ring-2 ring-[#047857]/25 shadow-xs"
                      : "border-emerald-950/12 opacity-75 hover:border-[#047857]/50 hover:opacity-100"
                  }`}
                >
                  <Image
                    src={img.url}
                    alt={img.altText ?? `${productTitle} miniatura ${idx + 1}`}
                    fill
                    sizes="84px"
                    className="object-contain p-1.5"
                  />
                  <span
                    className={`absolute bottom-1 right-1 rounded-md px-1 py-0.2 font-mono text-[9px] font-bold leading-tight ${
                      isCurrent
                        ? "bg-[#047857] text-white"
                        : "bg-white/90 text-ink/75"
                    }`}
                  >
                    {idx + 1}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Visor Pantalla Completa con Zoom, Swipe Táctil y Teclado */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Visor de imagen en pantalla completa: ${productTitle}`}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 p-3 text-white backdrop-blur-md sm:p-6 lg:p-8"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-200">
              <span className="truncate">{productTitle}</span>
              {hasMultiple && (
                <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[11px] text-white">
                  {safeIndex + 1} / {validImages.length}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomedInLightbox((z) => !z)}
                className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                {zoomedInLightbox ? "1x" : "Zoom +"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false);
                  setZoomedInLightbox(false);
                }}
                aria-label="Cerrar visor de imagen"
                className="rounded-full bg-[#047857] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#065F46]"
              >
                ✕ Cerrar
              </button>
            </div>
          </div>

          <div
            onClick={() => setZoomedInLightbox((z) => !z)}
            className="relative my-auto flex flex-1 items-center justify-center overflow-hidden"
          >
            <div
              className={`relative h-[64dvh] w-full max-w-4xl transition-transform duration-300 sm:h-[72dvh] ${
                zoomedInLightbox ? "scale-150 cursor-zoom-out" : "scale-100 cursor-zoom-in"
              }`}
            >
              <Image
                src={activeImage.url}
                alt={activeImage.altText ?? productTitle}
                fill
                sizes="95vw"
                className="object-contain"
              />
            </div>

            {hasMultiple && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goPrev();
                  }}
                  aria-label="Imagen anterior"
                  className="absolute left-1.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-slate-900/85 text-lg font-bold text-white hover:bg-[#047857] sm:left-3 sm:size-11"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goNext();
                  }}
                  aria-label="Siguiente imagen"
                  className="absolute right-1.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-slate-900/85 text-lg font-bold text-white hover:bg-[#047857] sm:right-3 sm:size-11"
                >
                  ›
                </button>
              </>
            )}
          </div>

          {/* Riel inferior de miniaturas dentro del visor en pantalla completa */}
          {hasMultiple && (
            <div className="no-scrollbar flex items-center justify-center gap-2 overflow-x-auto border-t border-white/10 pt-3">
              {validImages.map((img, idx) => {
                const isCurrent = idx === safeIndex;
                return (
                  <button
                    key={`lb-thumb-${img.url}-${idx}`}
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      setZoomedInLightbox(false);
                    }}
                    className={`relative size-14 shrink-0 overflow-hidden rounded-xl border-2 bg-white/95 transition-all sm:size-16 ${
                      isCurrent
                        ? "border-[#10b981] ring-2 ring-[#10b981]/40"
                        : "border-white/20 opacity-60 hover:opacity-100"
                    }`}
                  >
                    <Image
                      src={img.url}
                      alt={img.altText ?? `${productTitle} ${idx + 1}`}
                      fill
                      sizes="64px"
                      className="object-contain p-1"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
