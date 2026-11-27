"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import {
  SAMBA_PET_FOOD_FINDER_CATALOG,
  useSambaPetExperience,
} from "@/components/storefront/SambaPetExperienceProvider";
import {
  CheckIcon,
  PlusIcon,
  StarIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import { getProductRatingSummary } from "@/lib/reviews/data";
import type { Product } from "@/lib/shopify/types";
import { formatMoney, stripHtml } from "@/lib/utils";

/**
 * Reusable SAMBA PET Equal-Height Product Card:
 * - Shows authorized product photos, SKU, COP price, real-time stock, variants, and units per presentation.
 * - Starts with 0 reviews for new SKUs until verified buyer reviews are recorded.
 */
export function ProductCard({
  product,
  priority = false,
}: {
  product: Product;
  priority?: boolean;
}) {
  const router = useRouter();
  const { addItem } = useCart();
  const { openReviewsPanel, reviews: globalReviews } = useSambaPetExperience();
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [adding, setAdding] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [added, setAdded] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const activeVariant =
    product.variants[selectedVariantIdx] ??
    product.variants.find((v) => v.availableForSale) ??
    product.variants[0];

  const galleryImages =
    product.images.length > 0
      ? product.images
      : product.featuredImage
        ? [product.featuredImage]
        : [];
  const safeImgIdx = activeImageIdx < galleryImages.length ? activeImageIdx : 0;
  const primaryImage =
    galleryImages[safeImgIdx] ??
    activeVariant?.image ??
    product.featuredImage ??
    null;
  const secondaryImage =
    safeImgIdx === 0 && galleryImages.length > 1 ? galleryImages[1]! : null;
  const ratingSummary = getProductRatingSummary(product.handle, product.reviewSummary);

  const categoryLabel = product.category || product.productType || "Productos para Perros";
  const cardBg = product.cardConfig?.backgroundColor || "#FFF8F0";
  const imgScale = product.cardConfig?.imageScale ?? 1;
  const imgPosX = product.cardConfig?.imagePositionX ?? 50;
  const imgPosY = product.cardConfig?.imagePositionY ?? 50;

  const availableQty =
    activeVariant?.availableQuantity ?? product.totalAvailableStock ?? 0;
  const isAvailable =
    Boolean(activeVariant?.availableForSale) &&
    (availableQty > 0 || product.availableForSale);

  const currentPriceNum = Number(
    activeVariant?.price?.amount ?? product.priceRange.minVariantPrice.amount ?? 0,
  );
  const compareAtPriceNum = Number(activeVariant?.compareAtPrice?.amount ?? 0);
  const hasValidDiscount =
    compareAtPriceNum > currentPriceNum && currentPriceNum > 0;
  const discountPercent = hasValidDiscount
    ? Math.round(((compareAtPriceNum - currentPriceNum) / compareAtPriceNum) * 100)
    : 0;

  const unitsPerPack = activeVariant?.unitsPerPack ?? 1;
  const finderProd = SAMBA_PET_FOOD_FINDER_CATALOG.find(
    (c) => c.handle === product.handle,
  );
  const finderVar =
    finderProd?.variants.find(
      (v) => v.id === activeVariant?.id || v.sku === activeVariant?.sku,
    ) ?? finderProd?.variants[selectedVariantIdx] ?? finderProd?.variants[0];
  const packageWeightLabel =
    finderVar?.weightLabel ??
    (product.handle.includes("galletas")
      ? `${200 * unitsPerPack} g`
      : `${unitsPerPack} kg`);
  const pricePerKiloCop =
    finderVar?.pricePerKiloCop ??
    Math.round(
      currentPriceNum /
        (product.handle.includes("galletas") ? 0.2 * unitsPerPack : unitsPerPack),
    );
  const cardReviewsCount = Math.max(
    ratingSummary.verifiedCount ?? 0,
    globalReviews.filter((r) => r.productHandle === product.handle).length,
  );
  const cleanSummary = stripHtml(product.description || "").trim();
  const benefitLine =
    cleanSummary ||
    "Elaborado y empacado en la planta industrial de Samba Pet con cierre hermético y trazabilidad de lote.";

  const handleQuickAdd = async () => {
    if (!activeVariant || !isAvailable || adding || buyingNow) return;
    setAdding(true);
    const ok = await addItem(activeVariant.id, 1);
    setAdding(false);
    if (ok) {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1600);
    }
  };

  const handleBuyNow = async () => {
    if (!activeVariant || !isAvailable || adding || buyingNow) return;
    setBuyingNow(true);
    const ok = await addItem(activeVariant.id, 1);
    setBuyingNow(false);
    if (ok) {
      router.push("/checkout");
    }
  };

  return (
    <article
      data-testid="product-card"
      className="group relative flex h-full w-full max-w-full flex-col justify-between rounded-2xl border border-[#192B46]/14 bg-white p-4 shadow-xs transition-all duration-300 hover:border-[#B94417]/50 hover:shadow-md sm:p-5"
    >
      {/* 1. Contenedor de Imagen Cuadrado con Slide Táctil */}
      <div
        style={{ backgroundColor: cardBg }}
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartXRef.current === null || galleryImages.length <= 1) return;
          const deltaX =
            (e.changedTouches[0]?.clientX ?? touchStartXRef.current) -
            touchStartXRef.current;
          touchStartXRef.current = null;
          if (Math.abs(deltaX) >= 32) {
            if (deltaX < 0) {
              setActiveImageIdx((prev) => (prev + 1) % galleryImages.length);
            } else {
              setActiveImageIdx(
                (prev) => (prev - 1 + galleryImages.length) % galleryImages.length,
              );
            }
          }
        }}
        className="relative aspect-square w-full shrink-0 overflow-hidden rounded-xl border border-[#192B46]/10"
      >
        <Link
          href={`/products/${product.handle}`}
          prefetch={true}
          onMouseEnter={() => router.prefetch(`/products/${product.handle}`)}
          aria-label={`Ver detalles de ${product.title}`}
          className="relative block h-full w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B94417]"
        >
          {primaryImage ? (
            <div
              style={{
                transform: `scale(${imgScale})`,
              }}
              className="relative h-full w-full transition-transform duration-500 ease-[var(--ease-out-quart)] group-hover:scale-[1.03]"
            >
              <Image
                src={primaryImage.url}
                alt={primaryImage.altText ?? product.title}
                fill
                priority={priority}
                loading={priority ? undefined : "lazy"}
                decoding="async"
                sizes="(min-width: 1024px) 30vw, (min-width: 768px) 45vw, 94vw"
                style={{ objectPosition: `${imgPosX}% ${imgPosY}%` }}
                className="object-cover"
              />
              {secondaryImage && (
                <Image
                  src={secondaryImage.url}
                  alt={secondaryImage.altText ?? `${product.title} vista alternativa`}
                  fill
                  loading="lazy"
                  decoding="async"
                  sizes="(min-width: 1024px) 30vw, (min-width: 768px) 45vw, 94vw"
                  style={{ objectPosition: `${imgPosX}% ${imgPosY}%` }}
                  className="hidden object-cover opacity-0 transition-opacity duration-500 lg:block lg:group-hover:opacity-100"
                />
              )}
            </div>
          ) : (
            <div className="grid h-full w-full place-items-center p-6 text-center text-xs font-medium text-[#273447]">
              <div className="space-y-1.5">
                <span className="inline-block rounded-full bg-[#192B46] px-2.5 py-1 text-[11px] font-bold text-white">
                  SAMBA PET
                </span>
                <p className="line-clamp-2 text-[#192B46]">{product.title}</p>
              </div>
            </div>
          )}
        </Link>

        {/* Insignias superiores */}
        <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1.5 sm:inset-x-2.5 sm:top-2.5">
          <span className="inline-flex max-w-[60%] items-center gap-1 truncate rounded-full border border-[#192B46]/20 bg-[#192B46]/90 px-2.5 py-1 text-[10px] font-bold tracking-wide text-white shadow-2xs backdrop-blur-md sm:text-[11px]">
            <span aria-hidden>🐾</span>
            <span className="truncate">{categoryLabel}</span>
          </span>

          <div className="flex shrink-0 items-center gap-1">
            {unitsPerPack > 1 ? (
              <span className="inline-flex items-center rounded-full bg-[#B94417] px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-2xs">
                Caja x {unitsPerPack} uds
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-[#192B46]/20 bg-white/95 px-2 py-0.5 text-[10px] font-bold text-[#192B46] shadow-2xs">
                1 Unidad
              </span>
            )}
          </div>
        </div>

        {/* Estado de Stock + Selector de Fotos Táctil */}
        <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-between gap-1.5 sm:inset-x-2.5 sm:bottom-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold shadow-2xs backdrop-blur-md sm:text-[11px] ${
              !isAvailable
                ? "bg-red-600/95 text-white"
                : availableQty <= 15
                  ? "bg-amber-500/95 text-[#192B46]"
                  : "bg-white/95 text-[#192B46]"
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${
                !isAvailable
                  ? "bg-white"
                  : availableQty <= 15
                    ? "bg-[#192B46]"
                    : "bg-emerald-600"
              }`}
            />
            <span>
              {!isAvailable
                ? "Agotado"
                : availableQty <= 15
                  ? `¡Últimas ${availableQty} disp.!`
                  : `${availableQty} disp. en stock`}
            </span>
          </span>

          {galleryImages.length > 1 && (
            <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-[#192B46]/15 bg-white/95 px-2 py-1 shadow-2xs backdrop-blur-md">
              {galleryImages.map((img, idx) => {
                const isCurrent = idx === safeImgIdx;
                return (
                  <button
                    key={`card-dot-${img.url}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`Ver foto ${idx + 1} de ${product.title}`}
                    className={`h-2 rounded-full transition-all ${
                      isCurrent ? "w-4 bg-[#B94417]" : "w-2 bg-[#192B46]/25 hover:bg-[#B94417]/60"
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 2. Cuerpo Estructurado de la Tarjeta */}
      <div className="mt-3.5 flex flex-1 flex-col justify-between">
        <div>
          {/* Slot A: SKU + Unidades por Presentación */}
          <div className="flex h-6 items-center justify-between gap-2 text-xs">
            <span className="truncate font-mono text-[11px] font-bold text-[#192B46]">
              SKU: {activeVariant?.sku ?? product.reference ?? "SAMBA"}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#B94417]">
              <VerifiedBadgeIcon size={12} />
              <span>
                {unitsPerPack > 1 ? `Contiene ${unitsPerPack} uds` : "Presentación 1 ud"}
              </span>
            </span>
          </div>

          {/* Slot B: Título del Producto */}
          <h3
            className="display-s mt-1.5 line-clamp-2 min-h-[3.2rem] text-[#192B46]"
            title={product.title}
          >
            <Link
              href={`/products/${product.handle}`}
              prefetch={true}
              onMouseEnter={() => router.prefetch(`/products/${product.handle}`)}
              className="transition-colors hover:text-[#B94417]"
            >
              {product.title}
            </Link>
          </h3>

          {/* Slot C: Beneficio / Descripción Corta */}
          <p className="mt-1 line-clamp-2 min-h-[2.35rem] text-xs leading-relaxed text-[#273447]">
            {benefitLine}
          </p>

          {/* Slot D: Selector de Presentación / Variantes */}
          <div className="mt-3 min-h-[5.4rem]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#273447]">
              Elige variante / presentación:
            </p>
            <div className="mt-1.5 grid grid-cols-1 gap-1.5">
              {product.variants.slice(0, 3).map((v, idx) => {
                const selected = idx === selectedVariantIdx;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setSelectedVariantIdx(idx);
                      if (v.image?.url) {
                        const matchedImgIdx = galleryImages.findIndex(
                          (img) => img.url === v.image?.url,
                        );
                        if (matchedImgIdx !== -1) {
                          setActiveImageIdx(matchedImgIdx);
                        }
                      }
                    }}
                    aria-pressed={selected}
                    title={v.title}
                    className={`flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${
                      selected
                        ? "border-[#192B46] bg-[#192B46] text-white shadow-2xs"
                        : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]"
                    }`}
                  >
                    <span className="line-clamp-1 flex-1 text-[11px] leading-tight sm:text-xs">
                      {v.title}
                    </span>
                    <span
                      className={`shrink-0 font-mono text-[11px] font-bold tabular-nums ${
                        selected ? "text-[#E2A856]" : "text-[#B94417]"
                      }`}
                    >
                      {formatMoney(v.price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. Footer Anclado al Fondo */}
        <div className="mt-auto border-t border-line pt-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => openReviewsPanel(product.handle, product.title)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#192B46] hover:text-[#B94417]"
            >
              <span className="flex items-center gap-0.5 text-[#EAB308]">
                <StarIcon size={12} />
                <span className="font-mono text-[#192B46]">★ Reseñas</span>
              </span>
              <span className="underline">
                ({cardReviewsCount} {cardReviewsCount === 1 ? "opinión" : "opiniones"})
              </span>
            </button>
            <span className="rounded bg-[#FFF8F0] px-2 py-0.5 font-mono text-[10px] font-bold text-[#B94417]">
              {packageWeightLabel}
            </span>
          </div>

          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#192B46]">
                  {unitsPerPack > 1 ? "Precio Caja / Pack" : "Precio Empaque"}
                </span>
                {hasValidDiscount && discountPercent > 0 && (
                  <span className="inline-flex items-center rounded-full bg-[#B94417] px-2 py-0.5 text-[10px] font-extrabold text-white">
                    -{discountPercent}%
                  </span>
                )}
              </div>
              {hasValidDiscount && activeVariant?.compareAtPrice ? (
                <p className="mt-0.5 text-[11px] text-[#273447]">
                  Antes:{" "}
                  <span className="font-mono font-semibold line-through tabular-nums">
                    {formatMoney(activeVariant.compareAtPrice)}
                  </span>
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] text-[#273447]">IVA incluido · Colombia</p>
              )}
            </div>
            <div className="shrink-0 text-right">
              <span
                data-testid="product-card-price"
                className="block font-[family-name:var(--font-display)] text-lg font-extrabold tabular-nums text-[#192B46] transition-all duration-300 sm:text-xl"
              >
                {formatMoney(activeVariant?.price ?? product.priceRange.minVariantPrice)}
              </span>
              <span className="block font-mono text-[10px] font-bold text-[#B94417]">
                ${pricePerKiloCop.toLocaleString("es-CO")} COP / kg
              </span>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={!isAvailable || adding || buyingNow}
              aria-label={`Agregar ${product.title} (${activeVariant?.title ?? ""}) al carrito`}
              className="btn btn-primary h-11 min-h-11 w-full justify-center px-3 text-xs"
            >
              {added ? (
                <>
                  <CheckIcon size={14} />
                  <span>¡Agregado!</span>
                </>
              ) : !isAvailable ? (
                <span>Agotado</span>
              ) : (
                <>
                  <PlusIcon size={13} />
                  <span>{adding ? "Agregando…" : "Agregar al carrito"}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleBuyNow}
              disabled={!isAvailable || adding || buyingNow}
              className="btn btn-secondary h-11 min-h-11 w-full justify-center px-3 text-xs"
            >
              <span>{buyingNow ? "Procesando…" : "Comprar ahora"}</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
