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
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || !hasMultiple) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const deltaX = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(deltaX) >= 40) {
      if (deltaX < 0) goNext();
      else goPrev();
    }
  };

  return (
    <div
      data-testid="product-image-gallery"
      className="w-full max-w-full select-none space-y-3.5"
    >
      {/* Escenario Principal de Imagen */}
      <div
        style={{ backgroundColor }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="group relative aspect-square w-full overflow-hidden rounded-2xl border border-emerald-950/12 shadow-xs"
      >
        <button
          type="button"
          onClick={() => {
            setLightboxOpen(true);
            setZoomedInLightbox(false);
          }}
          aria-label={`Ampliar imagen ${safeIndex + 1} de ${validImages.length}: ${activeImage.altText ?? productTitle}`}
          className="relative block h-full w-full cursor-zoom-in p-4 sm:p-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
        >
          <Image
            key={activeImage.url}
            src={activeImage.url}
            alt={activeImage.altText ?? `${productTitle} — Vista ${safeIndex + 1}`}
            fill
            priority={safeIndex === 0}
            sizes="(min-width: 1024px) 52vw, 94vw"
            className="object-contain p-2 transition-transform duration-500 ease-[var(--ease-out-quart)] group-hover:scale-[1.03]"
          />
        </button>

        {/* Controles Anterior / Siguiente (Solo cuando hay múltiples imágenes) */}
        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Imagen anterior"
              className="absolute left-3 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-emerald-950/15 bg-white/95 text-ink shadow-sm backdrop-blur-md transition-all hover:border-[#047857] hover:bg-[#047857] hover:text-white focus-visible:outline-2 focus-visible:outline-[#047857]"
            >
              <span aria-hidden className="text-base font-bold leading-none">
                ‹
              </span>
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Siguiente imagen"
              className="absolute right-3 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-emerald-950/15 bg-white/95 text-ink shadow-sm backdrop-blur-md transition-all hover:border-[#047857] hover:bg-[#047857] hover:text-white focus-visible:outline-2 focus-visible:outline-[#047857]"
            >
              <span aria-hidden className="text-base font-bold leading-none">
                ›
              </span>
            </button>
          </>
        )}

        {/* Barra Inferior del Escenario: Contador de posición + Botón Zoom */}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
          {hasMultiple ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-950/12 bg-white/95 px-3 py-1 text-xs font-bold tabular-nums text-ink shadow-2xs backdrop-blur-md">
              <span>
                {safeIndex + 1} / {validImages.length}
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
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#047857]/30 bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#047857] shadow-2xs backdrop-blur-md transition-colors hover:bg-[#047857] hover:text-white focus-visible:outline-2 focus-visible:outline-[#047857]"
          >
            <span aria-hidden>🔍</span>
            <span>Ampliar vista</span>
          </button>
        </div>
      </div>

      {/* Indicadores de Posición en Móvil + Riel de Miniaturas Interactivas */}
      {hasMultiple && (
        <div className="space-y-2.5">
          {/* Puntos indicadores táctiles para móvil */}
          <div
            className="flex items-center justify-center gap-1.5 sm:hidden"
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
                    isCurrent ? "w-6 bg-[#047857]" : "w-2 bg-emerald-950/20"
                  }`}
                />
              );
            })}
          </div>

          {/* Miniaturas clicables */}
          <div
            className="no-scrollbar flex items-center gap-2.5 overflow-x-auto py-1"
            role="listbox"
            aria-label="Miniaturas de galería del producto"
          >
            {validImages.map((img, idx) => {
              const isCurrent = idx === safeIndex;
              return (
                <button
                  key={`thumb-${img.url}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isCurrent}
                  aria-label={`Ver imagen ${idx + 1} de ${validImages.length}`}
                  onClick={() => setActiveIndex(idx)}
                  style={{ backgroundColor }}
                  className={`relative aspect-square size-18 shrink-0 overflow-hidden rounded-xl border-2 transition-all sm:size-20 focus-visible:outline-2 focus-visible:outline-[#047857] ${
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
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Visor Pantalla Completa con Zoom y Teclado */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Visor de imagen en pantalla completa: ${productTitle}`}
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/92 p-4 text-white backdrop-blur-md sm:p-8"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="text-xs font-semibold text-slate-300">
              <span>{productTitle}</span>
              {hasMultiple && (
                <span className="ml-2 rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] text-white">
                  {safeIndex + 1} / {validImages.length}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomedInLightbox((z) => !z)}
                className="rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                {zoomedInLightbox ? "Alejar (1x)" : "Zoom (1.6x)"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false);
                  setZoomedInLightbox(false);
                }}
                aria-label="Cerrar visor de imagen"
                className="rounded-full bg-[#047857] px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#065F46]"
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
              className={`relative h-[72dvh] w-full max-w-4xl transition-transform duration-300 ${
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
                  className="absolute left-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-slate-900/80 text-lg font-bold text-white hover:bg-[#047857]"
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
                  className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-slate-900/80 text-lg font-bold text-white hover:bg-[#047857]"
                >
                  ›
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
