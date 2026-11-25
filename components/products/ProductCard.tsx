"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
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
 * Reusable VIDECOL / Quavite Premium Equal-Height Product Card:
 * - Enforces 100% identical card height (`h-full flex-col justify-between`) across every row
 *   regardless of title length, variant count, variant label width, review count, or description.
 * - Balanced square image container (`aspect-square`, `object-fit: contain`) without double padding,
 *   allowing product photography to fill the frame cleanly without distortion or cropping.
 * - Fixed-height slots for SKU/badge, 2-line title (`min-h-[3.15rem]`), 2-line benefit summary
 *   (`min-h-[2.35rem]`), and uniform presentation stack (`min-h-[4.5rem]`).
 * - Bottom-anchored price + shipping + dual-action CTAs (`mt-auto`) so prices and buttons
 *   align horizontally pixel-for-pixel across neighboring cards.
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
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [adding, setAdding] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [added, setAdded] = useState(false);
  const [couponActive, setCouponActive] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const activeVariant =
    product.variants[selectedVariantIdx] ??
    product.variants.find((v) => v.availableForSale) ??
    product.variants[0];

  const isFilterVariantForCoupon =
    activeVariant?.id === "var-fil-001-ind" ||
    (product.handle === "quavite-chrome-pro" && !activeVariant?.id?.includes("fam"));

  useEffect(() => {
    const syncCoupon = () => {
      try {
        const saved = window.sessionStorage.getItem("videcol_active_coupon_v1");
        // Predeterminado activo para el filtro de agua (FIL-001-IND)
        if (saved === null && isFilterVariantForCoupon) {
          setCouponActive(true);
        } else {
          setCouponActive((saved ?? "").trim().toUpperCase() === "VIDECOL5");
        }
      } catch {
        // Ignore storage error
      }
    };
    const rafId = window.requestAnimationFrame(syncCoupon);
    window.addEventListener("videcol-coupon-change", syncCoupon);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("videcol-coupon-change", syncCoupon);
    };
  }, [isFilterVariantForCoupon]);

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

  const isEcological = product.businessLine === "ECOLOGICAL_PRODUCTS";
  const businessLineLabel = isEcological ? "Desechables ecológicos" : "Filtros de agua";

  const cardBg =
    product.cardConfig?.backgroundColor || (isEcological ? "#ECFDF5" : "#F4F8FB");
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

  const showCompostableClaim = Boolean(
    product.sustainability?.isCompostable &&
      product.sustainability?.certificationStandard?.trim(),
  );

  const cleanSummary = stripHtml(product.description || "").trim();
  const benefitLine = showCompostableClaim
    ? `♻️ ${product.sustainability?.certificationStandard} · ${cleanSummary}`
    : cleanSummary ||
      (isEcological
        ? "Material 100% biodegradable y compostable certificado para uso comercial y hogar."
        : "Tecnología original Geyser Aragon con filtración multietapa grado alimenticio libre de BPA.");

  const handleQuickAdd = async () => {
    if (!activeVariant || !isAvailable || adding || buyingNow) return;
    if (isFilterVariantForCoupon) {
      try {
        window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
        window.dispatchEvent(new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }));
      } catch {
        // Ignore storage error
      }
    }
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
    if (isFilterVariantForCoupon) {
      try {
        window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
        window.dispatchEvent(new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }));
      } catch {
        // Ignore storage error
      }
    }
    setBuyingNow(true);
    const ok = await addItem(activeVariant.id, 1);
    setBuyingNow(false);
    if (ok) {
      router.push("/checkout");
    }
  };

  const isEligibleForVidecol5Card = isFilterVariantForCoupon;
  const videcol5CardDiscount = isEligibleForVidecol5Card
    ? Math.round(currentPriceNum * 0.05)
    : 0;
  const videcol5CardFinalPrice = currentPriceNum - videcol5CardDiscount;

  return (
    <article
      data-testid="product-card"
      className="group relative flex h-full w-full max-w-full flex-col justify-between rounded-2xl border border-emerald-950/12 bg-white p-4 shadow-xs transition-all duration-300 hover:border-[#047857]/45 hover:shadow-md sm:p-5"
    >
      {/* 1. Contenedor de Imagen Cuadrado con Slide Táctil (Mobile, Tablet & Desktop) */}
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
        className="relative aspect-square w-full shrink-0 overflow-hidden rounded-xl border border-emerald-950/10"
      >
        <Link
          href={`/products/${product.handle}`}
          prefetch={true}
          onMouseEnter={() => router.prefetch(`/products/${product.handle}`)}
          aria-label={`Ver detalles de ${product.title}`}
          className="relative block h-full w-full p-2 sm:p-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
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
                className="object-contain p-1.5"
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
                  className="hidden object-contain p-1.5 opacity-0 transition-opacity duration-500 lg:block lg:group-hover:opacity-100"
                />
              )}
            </div>
          ) : (
            <div className="grid h-full w-full place-items-center p-6 text-center text-xs font-medium text-mute">
              <div className="space-y-1.5">
                <span className="inline-block rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-bold text-[#047857]">
                  VIDECOL
                </span>
                <p className="line-clamp-2 text-ink">{product.title}</p>
              </div>
            </div>
          )}
        </Link>

        {/* Insignias superiores sin colisión en pantallas pequeñas */}
        <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1.5 sm:inset-x-2.5 sm:top-2.5">
          <span
            className={`inline-flex max-w-[58%] items-center gap-1 truncate rounded-full border px-2.5 py-1 text-[10px] font-bold tracking-wide shadow-2xs backdrop-blur-md sm:text-[11px] ${
              isEcological
                ? "border-[#047857] bg-[#047857] text-white"
                : "border-[#047857]/30 bg-[#ECFDF5]/95 text-[#047857]"
            }`}
          >
            <span aria-hidden>{isEcological ? "🌱" : "💧"}</span>
            <span className="truncate">{businessLineLabel}</span>
          </span>

          <div className="flex shrink-0 items-center gap-1">
            {hasValidDiscount && discountPercent > 0 && (
              <span className="inline-flex items-center rounded-full bg-[#047857] px-2 py-0.5 text-[10px] font-extrabold text-white shadow-2xs">
                -{discountPercent}%
              </span>
            )}
            {(ratingSummary.verifiedCount ?? 0) > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#047857]/25 bg-white/95 px-2 py-0.5 text-[11px] font-bold text-ink shadow-2xs backdrop-blur-md">
                <StarIcon size={12} className="text-[#EAB308]" />
                <span>
                  {ratingSummary.rating.toFixed(1)} ({ratingSummary.verifiedCount})
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#047857]/25 bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#047857] shadow-2xs backdrop-blur-md">
                <span>Garantía Oficial</span>
              </span>
            )}
          </div>
        </div>

        {/* Estado de Stock + Selector de Fotos Táctil en Esquina Inferior */}
        <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-between gap-1.5 sm:inset-x-2.5 sm:bottom-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold shadow-2xs backdrop-blur-md sm:text-[11px] ${
              !isAvailable
                ? "bg-red-600/95 text-white"
                : availableQty <= 15
                  ? "bg-amber-500/95 text-ink"
                  : "bg-white/95 text-[#047857]"
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${
                !isAvailable
                  ? "bg-white"
                  : availableQty <= 15
                    ? "bg-ink"
                    : "bg-[#047857]"
              }`}
            />
            <span>
              {!isAvailable
                ? "Agotado"
                : availableQty <= 15
                  ? `¡Últimas ${availableQty} uds!`
                  : `Disponible · ${availableQty} en stock`}
            </span>
          </span>

          {galleryImages.length > 1 ? (
            <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-emerald-950/12 bg-white/95 px-2 py-1 shadow-2xs backdrop-blur-md">
              {galleryImages.map((img, idx) => {
                const isCurrent = idx === safeImgIdx;
                return (
                  <button
                    key={`card-dot-${img.url}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`Ver foto ${idx + 1} de ${product.title}`}
                    className={`h-2 rounded-full transition-all ${
                      isCurrent ? "w-4 bg-[#047857]" : "w-2 bg-emerald-950/25 hover:bg-[#047857]/60"
                    }`}
                  />
                );
              })}
            </div>
          ) : (
            product.category && (
              <span className="max-w-[44%] truncate rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-semibold text-ink/80 shadow-2xs backdrop-blur-md">
                {product.category}
              </span>
            )
          )}
        </div>
      </div>

      {/* 2. Cuerpo Estructurado de la Tarjeta (Flex-1 con Slots de Altura Controlada) */}
      <div className="mt-3.5 flex flex-1 flex-col justify-between">
        <div>
          {/* Slot A: SKU + Sello Pago Contra Entrega (Altura fija 24px) */}
          <div className="flex h-6 items-center justify-between gap-2 text-xs">
            <span className="truncate font-mono text-[11px] font-bold text-[#047857]">
              {activeVariant?.sku ?? product.reference ?? "VIDECOL"}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
              <VerifiedBadgeIcon size={12} />
              <span>Pago Contra Entrega</span>
            </span>
          </div>

          {/* Slot B: Título del Producto (Reserva exacta de 2 líneas = min-h-[3.2rem]) */}
          <h3
            className="display-s mt-1.5 line-clamp-2 min-h-[3.2rem] text-ink"
            title={product.title}
          >
            <Link
              href={`/products/${product.handle}`}
              prefetch={true}
              onMouseEnter={() => router.prefetch(`/products/${product.handle}`)}
              className="transition-colors hover:text-[#047857] focus-visible:outline-2 focus-visible:outline-[#047857]"
            >
              {product.title}
            </Link>
          </h3>

          {/* Slot C: Beneficio / Descripción Corta (Reserva exacta de 2 líneas = min-h-[2.35rem]) */}
          <p className="mt-1 line-clamp-2 min-h-[2.35rem] text-xs leading-relaxed text-mute">
            {benefitLine}
          </p>

          {/* Slot D: Selector de Presentación / Variantes en Pila Uniforme (min-h-[5.1rem]) */}
          <div className="mt-3 min-h-[5.1rem]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-mute">
              Selecciona presentación:
            </p>
            <div className="mt-1.5 grid grid-cols-1 gap-1.5">
              {product.variants.slice(0, 2).map((v, idx) => {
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
                    className={`flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#047857] ${
                      selected
                        ? "border-[#047857] bg-[#047857] text-white shadow-2xs"
                        : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
                    }`}
                  >
                    <span className="line-clamp-2 flex-1 text-[11px] leading-tight sm:text-xs">
                      {v.title}
                    </span>
                    <span
                      className={`shrink-0 font-mono text-[11px] font-bold tabular-nums ${
                        selected ? "text-emerald-100" : "text-[#047857]/90"
                      }`}
                    >
                      {formatMoney(v.price)}
                    </span>
                  </button>
                );
              })}
              {product.variants.length === 1 && (
                <div
                  aria-hidden
                  className="flex min-h-8 w-full items-center justify-between rounded-lg border border-dashed border-emerald-900/12 bg-bone/50 px-2.5 py-1 text-[11px] text-mute"
                >
                  <span>Unidad individual verificada</span>
                  <span className="font-semibold text-[#047857]">Envío inmediato</span>
                </div>
              )}
              {product.variants.length > 2 && (
                <Link
                  href={`/products/${product.handle}`}
                  className="text-right text-[11px] font-semibold text-[#047857] hover:underline"
                >
                  +{product.variants.length - 2} presentaciones más →
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* 3. Footer Anclado al Fondo (mt-auto): Oferta Antes/Después en COP + Bono VIDECOL5 + Envío + Botones 50/50 */}
        <div className="mt-auto border-t border-line pt-3.5">
          {/* Fila de Estrellas + Ver Opiniones junto al Precio (Si tiene 0 opiniones, omite promedio y estrellas) */}
          <div className="mb-2 flex items-center justify-between gap-2">
            <Link
              href={`/products/${product.handle}#reviews`}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#047857] hover:underline"
            >
              {(ratingSummary.verifiedCount ?? 0) > 0 ? (
                <>
                  <span className="flex items-center gap-0.5 text-[#EAB308]">
                    <StarIcon size={12} />
                    <span className="font-mono text-ink">
                      {ratingSummary.rating.toFixed(1)}
                    </span>
                  </span>
                  <span className="underline">
                    Ver opiniones ({ratingSummary.verifiedCount})
                  </span>
                </>
              ) : (
                <span className="text-mute underline hover:text-[#047857]">
                  Aún no hay reseñas · Ver opiniones
                </span>
              )}
            </Link>
            {(ratingSummary.verifiedCount ?? 0) > 0 && (
              <span className="text-[10px] font-semibold text-mute">
                ✓ Verificadas
              </span>
            )}
          </div>

          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#047857]">
                  {isEligibleForVidecol5Card && couponActive
                    ? "✓ Bono VIDECOL5 Activo"
                    : hasValidDiscount
                      ? "🔥 Oferta Hoy"
                      : "Precio Oficial"}
                </span>
                {isEligibleForVidecol5Card && couponActive ? (
                  <span className="inline-flex items-center rounded-full bg-[#047857] px-2 py-0.5 text-[10px] font-extrabold text-white">
                    -5% BONO
                  </span>
                ) : (
                  hasValidDiscount &&
                  discountPercent > 0 && (
                    <span className="inline-flex items-center rounded-full bg-[#047857] px-2 py-0.5 text-[10px] font-extrabold text-white">
                      -{discountPercent}%
                    </span>
                  )
                )}
                {activeVariant?.unitsPerPack && activeVariant.unitsPerPack > 1 && (
                  <span className="inline-block rounded bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-bold text-[#047857]">
                    Pack x{activeVariant.unitsPerPack}
                  </span>
                )}
              </div>
              {isEligibleForVidecol5Card && couponActive ? (
                <p className="mt-0.5 text-[11px] text-mute">
                  Sin bono:{" "}
                  <span className="font-mono font-semibold line-through tabular-nums">
                    ${currentPriceNum.toLocaleString("es-CO")} COP
                  </span>
                </p>
              ) : hasValidDiscount && activeVariant?.compareAtPrice ? (
                <p className="mt-0.5 text-[11px] text-mute">
                  Antes:{" "}
                  <span className="font-mono font-semibold line-through tabular-nums">
                    {formatMoney(activeVariant.compareAtPrice)}
                  </span>
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] text-mute">IVA incluido · Colombia</p>
              )}
            </div>
            <div className="shrink-0 text-right">
              <span
                data-testid="product-card-price"
                className={`block font-[family-name:var(--font-display)] text-lg font-extrabold tabular-nums sm:text-xl ${
                  isEligibleForVidecol5Card && couponActive ? "text-[#047857]" : "text-ink"
                }`}
              >
                {isEligibleForVidecol5Card && couponActive
                  ? `$${videcol5CardFinalPrice.toLocaleString("es-CO")} COP`
                  : formatMoney(activeVariant?.price ?? product.priceRange.minVariantPrice)}
              </span>
              {isEligibleForVidecol5Card && couponActive ? (
                <span className="block text-[10px] font-bold text-[#047857]">
                  Ahorras ${videcol5CardDiscount.toLocaleString("es-CO")} COP con VIDECOL5
                </span>
              ) : (
                hasValidDiscount &&
                compareAtPriceNum > currentPriceNum && (
                  <span className="block text-[10px] font-bold text-[#047857]">
                    Ahorras{" "}
                    {formatMoney({
                      amount: String(compareAtPriceNum - currentPriceNum),
                      currencyCode:
                        activeVariant?.price.currencyCode ??
                        product.priceRange.minVariantPrice.currencyCode,
                    })}
                  </span>
                )
              )}
            </div>
          </div>

          {isEligibleForVidecol5Card && videcol5CardDiscount > 0 && (
            <button
              type="button"
              onClick={() => {
                try {
                  if (couponActive) {
                    window.sessionStorage.removeItem("videcol_active_coupon_v1");
                    window.dispatchEvent(new CustomEvent("videcol-coupon-change", { detail: "" }));
                    setCouponActive(false);
                  } else {
                    window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
                    window.dispatchEvent(
                      new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }),
                    );
                    setCouponActive(true);
                  }
                } catch {
                  // Ignore storage error
                }
              }}
              className={`mt-2 flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-all ${
                couponActive
                  ? "border-[#047857] bg-[#047857] text-white shadow-2xs"
                  : "border-emerald-700/35 bg-emerald-50/90 text-[#047857] hover:bg-emerald-100"
              }`}
            >
              <span className="font-bold">
                {couponActive
                  ? `✓ Bono VIDECOL5 aplicado (-$${videcol5CardDiscount.toLocaleString("es-CO")} COP)`
                  : `🎟️ Aplicar bono VIDECOL5 → $${videcol5CardFinalPrice.toLocaleString("es-CO")} COP`}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                  couponActive
                    ? "bg-white/20 text-white"
                    : "bg-[#047857] text-white"
                }`}
              >
                {couponActive ? "Activo" : "Aplicar -5%"}
              </span>
            </button>
          )}

          <p className="mt-1.5 line-clamp-2 min-h-[2.1rem] text-[11px] leading-snug text-mute">
            Envío gratis pagando en línea. En contraentrega pagas el envío hoy y los productos al recibir.
          </p>

          {/* Botones Unificados en Verde VIDECOL (h-11 = 44px altura exacta) */}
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
