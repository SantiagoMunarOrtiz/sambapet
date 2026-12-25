"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ShopImage } from "@/lib/shopify/types";
import { cn } from "@/lib/utils";

export interface ProductImageGalleryProps {
  images: ShopImage[];
  productTitle: string;
  backgroundColor?: string;
  externalActiveImageUrl?: string | null;
}

/**
 * SAMBA PET — Galería 1:1 Universal Sin Controles Encima de las Fotos:
 * - Contenedor cuadrado 1:1 a 100 % de ancho (`aspect-square w-full object-contain`, base 1080x1080)
 *   sobre fondo `#FFF8F0` para eliminar cualquier salto de altura al pasar diapositivas (CLS = 0).
 * - Cero flechas principales, contadores "1 / N", botones "Ampliar" ni insignias cubriendo la foto:
 *   en el borde del lienzo solo quedan las pestañas laterales ultra-delgadas (`w-5 sm:w-6`).
 * - Barra segmentada tipo "Stories" (`role="tablist"`), botones "Anterior / Siguiente foto",
 *   botón "Ampliar" (lightbox con zoom y teclado Escape/Flechas) y riel de miniaturas viven
 *   en su barra dedicada fuera y debajo de la imagen.
 */
export function ProductImageGallery({
  images,
  productTitle,
  backgroundColor = "#FFF8F0",
  externalActiveImageUrl,
}: ProductImageGalleryProps) {
  const validImages: ShopImage[] = useMemo(
    () =>
      images.length > 0
        ? images
        : [
            {
              url: "/images/products/IMG_7046.webp",
              altText: productTitle,
              width: 1080,
              height: 1080,
            },
          ],
    [images, productTitle],
  );

  const resolvedBg =
    backgroundColor &&
    (backgroundColor.toUpperCase() === "#FFF8F0" ||
      backgroundColor.toUpperCase() === "#FFFFFF")
      ? backgroundColor
      : "#FFF8F0";

  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomedInLightbox, setZoomedInLightbox] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const safeIndex = activeIndex < validImages.length ? activeIndex : 0;
  const activeImage = validImages[safeIndex] ?? validImages[0]!;
  const hasMultiple = validImages.length > 1;

  // Instant sync when variant image URL changes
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

  useEffect(() => {
    const btn = thumbRefs.current[safeIndex];
    if (!btn) return;
    try {
      btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    } catch {
      // Ignore in environments without scrollIntoView options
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
    if (Math.abs(deltaX) >= 34 && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX < 0) goNext();
      else goPrev();
    }
  };

  return (
    <div
      data-testid="product-image-gallery"
      className="w-full max-w-full select-none space-y-2.5"
    >
      {/* 1. Lienzo Cuadrado 1:1 a 100 % de Ancho (1080x1080, object-contain, Fondo #FFF8F0, Sin Controles Encima) */}
      <div
        style={{ backgroundColor: resolvedBg }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="group relative aspect-square w-full overflow-hidden rounded-2xl border border-[#192B46]/12 shadow-2xs"
      >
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
              aria-label={`Ampliar foto ${idx + 1} de ${validImages.length}: ${img.altText ?? productTitle}`}
              className="relative flex h-full w-full shrink-0 cursor-zoom-in items-center justify-center p-3 sm:p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B94417]"
            >
              <Image
                src={img.url}
                alt={img.altText ?? `${productTitle} — Vista ${idx + 1}`}
                width={1080}
                height={1080}
                priority={idx === 0}
                fetchPriority={idx === 0 ? "high" : "auto"}
                loading={idx === 0 ? "eager" : "lazy"}
                sizes="(min-width: 1024px) 48vw, (min-width: 768px) 46vw, 94vw"
                className="aspect-square h-full w-full object-contain transition-transform duration-500 ease-[var(--ease-out-quart)] group-hover:scale-[1.02]"
              />
            </button>
          ))}
        </div>

        {/* Únicamente pestañas laterales ultra-delgadas al ras del borde (w-5 / sm:w-6) */}
        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Anterior foto"
              className="animate-samba-edge-pulse absolute left-0 top-1/2 z-10 flex h-14 w-5 -translate-y-1/2 items-center justify-center rounded-r-lg border-y border-r border-[#192B46]/15 bg-white/80 text-sm font-bold text-[#192B46] shadow-2xs transition-colors hover:bg-[#192B46] hover:text-white sm:w-6"
            >
              <span aria-hidden>‹</span>
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Siguiente foto"
              className="animate-samba-edge-pulse absolute right-0 top-1/2 z-10 flex h-14 w-5 -translate-y-1/2 items-center justify-center rounded-l-lg border-y border-l border-[#192B46]/15 bg-white/80 text-sm font-bold text-[#192B46] shadow-2xs transition-colors hover:bg-[#192B46] hover:text-white sm:w-6"
            >
              <span aria-hidden>›</span>
            </button>
          </>
        )}
      </div>

      {/* 2. Barra Dedicada FUERA de la Imagen: Stories (role="tablist") + Anterior/Siguiente + Ampliar + Miniaturas */}
      <div className="rounded-2xl border border-[#192B46]/12 bg-white p-2.5 shadow-2xs sm:p-3">
        {hasMultiple && (
          <div
            role="tablist"
            aria-label="Progreso de galería del producto"
            className="mb-2 flex items-center gap-1.5"
          >
            {validImages.map((img, idx) => {
              const isCurrent = idx === safeIndex;
              return (
                <button
                  key={`story-tab-${img.url}-${idx}`}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={`Ir a foto ${idx + 1} de ${validImages.length}`}
                  onClick={() => setActiveIndex(idx)}
                  className="flex h-6 flex-1 items-center"
                >
                  <span
                    className={cn(
                      "block h-1.5 w-full rounded-full transition-colors",
                      isCurrent ? "bg-[#B94417]" : "bg-[#192B46]/18 hover:bg-[#B94417]/45",
                    )}
                  />
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {hasMultiple ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={goPrev}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#192B46]/15 bg-[#FFF8F0] px-2.5 py-1 text-[11px] font-bold text-[#192B46] transition-colors hover:bg-[#192B46] hover:text-white"
              >
                ‹ Anterior foto
              </button>
              <span className="px-1.5 font-mono text-[11px] font-bold tabular-nums text-[#273447]">
                {safeIndex + 1} / {validImages.length}
              </span>
              <button
                type="button"
                onClick={goNext}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#192B46]/15 bg-[#FFF8F0] px-2.5 py-1 text-[11px] font-bold text-[#192B46] transition-colors hover:bg-[#192B46] hover:text-white"
              >
                Siguiente foto ›
              </button>
            </div>
          ) : (
            <span className="text-[11px] font-semibold text-[#273447]">
              Vista oficial del producto · 1 / 1
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              setLightboxOpen(true);
              setZoomedInLightbox(false);
            }}
            aria-label="Ampliar imagen en pantalla completa"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#192B46]/20 bg-[#FFF8F0] px-3 py-1 text-[11px] font-bold text-[#192B46] transition-colors hover:border-[#B94417] hover:bg-[#B94417] hover:text-white"
          >
            <span aria-hidden>🔍</span>
            <span>Ampliar</span>
          </button>
        </div>

        {hasMultiple && (
          <div
            className="no-scrollbar mt-2.5 flex snap-x snap-mandatory items-center gap-2 overflow-x-auto pt-0.5"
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
                  aria-label={`Ver foto ${idx + 1} de ${validImages.length}`}
                  onClick={() => setActiveIndex(idx)}
                  style={{ backgroundColor: resolvedBg }}
                  className={cn(
                    "relative aspect-square size-16 shrink-0 snap-center overflow-hidden rounded-xl border-2 p-1 transition-all sm:size-18",
                    isCurrent
                      ? "border-[#B94417] ring-2 ring-[#B94417]/25 shadow-2xs"
                      : "border-[#192B46]/14 opacity-75 hover:border-[#B94417]/50 hover:opacity-100",
                  )}
                >
                  <Image
                    src={img.url}
                    alt={img.altText ?? `${productTitle} miniatura ${idx + 1}`}
                    width={160}
                    height={160}
                    loading="lazy"
                    sizes="72px"
                    className="h-full w-full object-contain"
                  />
                  <span
                    className={cn(
                      "absolute bottom-0.5 right-0.5 rounded px-1 font-mono text-[9px] font-extrabold leading-tight",
                      isCurrent
                        ? "bg-[#B94417] text-white"
                        : "bg-[#192B46]/85 text-[#FFF8F0]",
                    )}
                  >
                    {idx + 1}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Modal Lightbox Pantalla Completa con Zoom, Swipe Táctil y Teclado (Escape / Flechas) */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Visor de imagen en pantalla completa: ${productTitle}`}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="fixed inset-0 z-[75] flex flex-col bg-[#111E33]/95 p-3 text-white backdrop-blur-md sm:p-6 lg:p-8"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-3">
            <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-[#FFF8F0]">
              <span className="truncate">{productTitle}</span>
              {hasMultiple && (
                <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[11px] text-[#E2A856]">
                  {safeIndex + 1} / {validImages.length}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomedInLightbox((z) => !z)}
                className="min-h-8 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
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
                className="min-h-8 rounded-full bg-[#B94417] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#963510]"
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
              className={cn(
                "relative h-[64dvh] w-full max-w-4xl transition-transform duration-300 sm:h-[72dvh]",
                zoomedInLightbox ? "scale-150 cursor-zoom-out" : "scale-100 cursor-zoom-in",
              )}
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
                  aria-label="Anterior foto en visor"
                  className="absolute left-1.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-white/25 bg-[#192B46]/90 text-lg font-bold text-white hover:bg-[#B94417] sm:left-3 sm:size-11"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goNext();
                  }}
                  aria-label="Siguiente foto en visor"
                  className="absolute right-1.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-white/25 bg-[#192B46]/90 text-lg font-bold text-white hover:bg-[#B94417] sm:right-3 sm:size-11"
                >
                  ›
                </button>
              </>
            )}
          </div>

          {hasMultiple && (
            <div className="no-scrollbar flex items-center justify-center gap-2 overflow-x-auto border-t border-white/15 pt-3">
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
                    className={cn(
                      "relative size-14 shrink-0 overflow-hidden rounded-xl border-2 bg-[#FFF8F0] p-1 transition-all sm:size-16",
                      isCurrent
                        ? "border-[#E2A856] ring-2 ring-[#E2A856]/45"
                        : "border-white/20 opacity-65 hover:opacity-100",
                    )}
                  >
                    <Image
                      src={img.url}
                      alt={img.altText ?? `${productTitle} ${idx + 1}`}
                      width={128}
                      height={128}
                      sizes="64px"
                      className="h-full w-full object-contain"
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
