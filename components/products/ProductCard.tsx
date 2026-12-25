"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
import {
  calculateSambaPetBonusPrice,
  cn,
  describePresentationCtaLabel,
  formatCop,
  formatMoney,
  getSambaPetPromoCycleState,
  stripHtml,
} from "@/lib/utils";

/**
 * SAMBA PET — Tarjeta Universal de Producto (Galería 1:1 Limpia + Paridad de Bono al Peso Exacto):
 * - Imagen 100 % cuadrada 1:1 (`aspect-square w-full object-contain`, base 1080x1080) sobre `#FFF8F0`
 *   sin insignias, contadores ni botones encima de la fotografía (solo pestañas laterales `w-5`).
 * - Barra Stories (`role="tablist"`), categoría, presentación y stock ubicados fuera de la foto.
 * - Precio con bono `-5 %` sincronizado al peso exacto con Hero, PDP, CartDrawer y Checkout.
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
  const [sessionCoupon, setSessionCoupon] = useState<string | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    const readSaved = () => {
      try {
        const raw = window.sessionStorage.getItem("sambapet_active_coupon_v1");
        setSessionCoupon(raw ? raw.trim().toUpperCase() : null);
      } catch {
        // Ignore storage error
      }
    };
    readSaved();
    const onCouponChange = (ev: Event) => {
      const custom = ev as CustomEvent<string>;
      setSessionCoupon(custom.detail ? custom.detail.trim().toUpperCase() : null);
    };
    window.addEventListener("sambapet-coupon-change", onCouponChange);
    return () => window.removeEventListener("sambapet-coupon-change", onCouponChange);
  }, []);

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

  const ratingSummary = getProductRatingSummary(product.handle, product.reviewSummary);
  const categoryLabel = product.category || product.productType || "Snacks y Galletas";

  const rawBg = product.cardConfig?.backgroundColor;
  const cardBg =
    rawBg &&
    (rawBg.toUpperCase() === "#FFF8F0" || rawBg.toUpperCase() === "#FFFFFF")
      ? rawBg
      : "#FFF8F0";

  const availableQty =
    activeVariant?.availableQuantity ?? product.totalAvailableStock ?? 0;
  const isAvailable =
    Boolean(activeVariant?.availableForSale) &&
    (availableQty > 0 || product.availableForSale);

  const currentPriceNum = Number(
    activeVariant?.price?.amount ?? product.priceRange.minVariantPrice.amount ?? 0,
  );
  const compareAtPriceNum = Number(activeVariant?.compareAtPrice?.amount ?? 0);

  const promoCycle = getSambaPetPromoCycleState();
  const bonusCalc = calculateSambaPetBonusPrice({
    basePriceCop: currentPriceNum,
    sku: activeVariant?.sku,
    variantTitle: activeVariant?.title,
    unitsPerPack: activeVariant?.unitsPerPack,
    couponCode: sessionCoupon,
  });

  const displayFinalPriceCop = bonusCalc.finalPriceCop;
  const struckReferenceCop = bonusCalc.eligible
    ? currentPriceNum
    : compareAtPriceNum > currentPriceNum
      ? compareAtPriceNum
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
  const weightKgDivisor = finderVar
    ? Math.max(0.05, finderVar.weightGrams / 1000)
    : product.handle.includes("galletas")
      ? 0.2 * unitsPerPack
      : unitsPerPack;
  const pricePerKiloCop = Math.round(displayFinalPriceCop / weightKgDivisor);

  const cardReviewsCount = ratingSummary.count ?? 0;
  const isBundleCard =
    product.handle === "kit-entrenamiento-y-nutricion-perros-samba-pet" ||
    (activeVariant?.sku ?? "").toUpperCase().startsWith("KIT-");
  const primaryActionLabel = describePresentationCtaLabel({
    unitsPerPack,
    isBundle: isBundleCard,
    variantTitle: activeVariant?.title,
  });
  const addedConfirmationLabel =
    unitsPerPack > 1 ? "✓ 1 empaque agregado" : "✓ 1 bolsa agregada";
  const cleanSummary = stripHtml(product.description || "").trim();
  const benefitLine =
    cleanSummary ||
    "Elaborado y empacado en la planta industrial de Samba Pet con cierre hermético y trazabilidad de lote.";

  const productHref = activeVariant?.sku
    ? `/products/${product.handle}?sku=${encodeURIComponent(activeVariant.sku)}`
    : `/products/${product.handle}`;

  const persistActiveCampaignInSession = () => {
    if (!bonusCalc.eligible || !bonusCalc.appliedCode) return;
    try {
      window.sessionStorage.setItem("sambapet_active_coupon_v1", bonusCalc.appliedCode);
      window.dispatchEvent(
        new CustomEvent("sambapet-coupon-change", { detail: bonusCalc.appliedCode }),
      );
    } catch {
      // Ignore storage error
    }
  };

  const handleQuickAdd = async () => {
    if (!activeVariant || !isAvailable || adding || buyingNow) return;
    persistActiveCampaignInSession();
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
    persistActiveCampaignInSession();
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
      {/* 1. Contenedor Cuadrado 1:1 (1080x1080, object-contain, Fondo #FFF8F0, Cero Controles Sobre la Foto) */}
      <div>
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
            href={productHref}
            prefetch={true}
            onMouseEnter={() => router.prefetch(`/products/${product.handle}`)}
            aria-label={`Ver detalles de ${product.title}`}
            className="relative flex h-full w-full items-center justify-center p-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B94417]"
          >
            {primaryImage ? (
              <Image
                src={primaryImage.url}
                alt={primaryImage.altText ?? product.title}
                width={640}
                height={640}
                priority={priority}
                loading={priority ? "eager" : "lazy"}
                decoding="async"
                sizes="(min-width: 1024px) 30vw, (min-width: 768px) 45vw, 92vw"
                className="aspect-square h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
              />
            ) : (
              <div className="grid h-full w-full place-items-center p-6 text-center text-xs font-medium text-[#273447]">
                <span className="inline-block rounded-full bg-[#192B46] px-2.5 py-1 text-[11px] font-bold text-white">
                  SAMBA PET
                </span>
              </div>
            )}
          </Link>

          {/* Únicamente pestañas laterales ultra-delgadas (w-5) al ras del borde */}
          {galleryImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setActiveImageIdx(
                    (prev) => (prev - 1 + galleryImages.length) % galleryImages.length,
                  )
                }
                aria-label={`Foto anterior de ${product.title}`}
                className="absolute left-0 top-1/2 z-10 flex h-12 w-5 -translate-y-1/2 items-center justify-center rounded-r-md border-y border-r border-[#192B46]/15 bg-white/80 text-xs font-bold text-[#192B46] transition-colors hover:bg-[#192B46] hover:text-white"
              >
                <span aria-hidden>‹</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setActiveImageIdx((prev) => (prev + 1) % galleryImages.length)
                }
                aria-label={`Siguiente foto de ${product.title}`}
                className="absolute right-0 top-1/2 z-10 flex h-12 w-5 -translate-y-1/2 items-center justify-center rounded-l-md border-y border-l border-[#192B46]/15 bg-white/80 text-xs font-bold text-[#192B46] transition-colors hover:bg-[#192B46] hover:text-white"
              >
                <span aria-hidden>›</span>
              </button>
            </>
          )}
        </div>

        {/* Barra Dedicada FUERA de la Foto: Stories (role="tablist") + Categoría + Stock */}
        <div className="mt-2 space-y-1.5">
          {galleryImages.length > 1 && (
            <div
              role="tablist"
              aria-label={`Fotos de ${product.title}`}
              className="flex items-center gap-1"
            >
              {galleryImages.map((img, idx) => {
                const isCurrent = idx === safeImgIdx;
                return (
                  <button
                    key={`card-story-${img.url}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`Ver foto ${idx + 1} de ${product.title}`}
                    className="flex h-6 flex-1 items-center"
                  >
                    <span
                      className={cn(
                        "block h-1.5 w-full rounded-full transition-colors",
                        isCurrent ? "bg-[#B94417]" : "bg-[#192B46]/18 hover:bg-[#B94417]/50",
                      )}
                    />
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#192B46] px-2.5 py-0.5 text-[10px] font-bold text-white">
              <span aria-hidden>🐾</span>
              <span>{categoryLabel}</span>
            </span>

            <div className="flex items-center gap-1.5">
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                  unitsPerPack > 1
                    ? "bg-[#B94417] text-white"
                    : "border border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46]",
                )}
              >
                {unitsPerPack > 1 ? `Pack/Caja x ${unitsPerPack} uds` : "1 Unidad"}
              </span>

              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                  !isAvailable
                    ? "bg-red-100 text-red-800"
                    : availableQty <= 15
                      ? "bg-[#E2A856]/30 text-[#4B2417]"
                      : "bg-[#FFF8F0] text-[#192B46]",
                )}
              >
                <span>
                  {!isAvailable
                    ? "Agotado"
                    : availableQty <= 15
                      ? `Últimas ${availableQty}`
                      : `${availableQty} disp.`}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Cuerpo Estructurado de la Tarjeta */}
      <div className="mt-3 flex flex-1 flex-col justify-between">
        <div>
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

          <h3
            className="display-s mt-1.5 line-clamp-2 min-h-[3.2rem] text-[#192B46]"
            title={product.title}
          >
            <Link
              href={productHref}
              prefetch={true}
              onMouseEnter={() => router.prefetch(`/products/${product.handle}`)}
              className="transition-colors hover:text-[#B94417]"
            >
              {product.title}
            </Link>
          </h3>

          <p className="mt-1 line-clamp-2 min-h-[2.35rem] text-xs leading-relaxed text-[#273447]">
            {benefitLine}
          </p>

          <div className="mt-3 min-h-[5.4rem]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#273447]">
              Elige variante / presentación:
            </p>
            <div className="mt-1.5 grid grid-cols-1 gap-1.5">
              {product.variants.slice(0, 3).map((v, idx) => {
                const selected = idx === selectedVariantIdx;
                const vPriceNum = Number(v.price.amount) || 0;
                const vBonus = calculateSambaPetBonusPrice({
                  basePriceCop: vPriceNum,
                  sku: v.sku,
                  variantTitle: v.title,
                  unitsPerPack: v.unitsPerPack,
                  couponCode: sessionCoupon,
                });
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
                    className={cn(
                      "flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors",
                      selected
                        ? "border-[#192B46] bg-[#192B46] text-white shadow-2xs"
                        : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]",
                    )}
                  >
                    <span className="line-clamp-1 flex-1 text-[11px] leading-tight sm:text-xs">
                      {selected ? `✓ ${v.title}` : v.title}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 font-mono text-[11px] font-bold tabular-nums",
                        selected ? "text-[#E2A856]" : "text-[#B94417]",
                      )}
                    >
                      {vBonus.eligible ? formatCop(vBonus.finalPriceCop) : formatMoney(v.price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. Footer Anclado al Fondo con Paridad Exacta de Precio con Bono */}
        <div className="mt-auto border-t border-line pt-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => openReviewsPanel(product.handle, product.title)}
              className="inline-flex min-h-6 items-center gap-1.5 text-[11px] font-bold text-[#192B46] hover:text-[#B94417]"
            >
              {cardReviewsCount > 0 ? (
                <>
                  <span className="flex items-center gap-0.5 text-[#E2A856]">
                    <StarIcon size={12} />
                    <span className="font-mono text-[#192B46]">
                      {ratingSummary.rating.toFixed(1)}
                    </span>
                  </span>
                  <span className="underline">
                    ({cardReviewsCount} {cardReviewsCount === 1 ? "reseña" : "reseñas"})
                  </span>
                </>
              ) : (
                <span className="text-[11px] font-medium text-[#273447] underline">
                  Aún no hay reseñas de este producto
                </span>
              )}
            </button>
            <span className="rounded bg-[#FFF8F0] px-2 py-0.5 font-mono text-[10px] font-bold text-[#B94417]">
              {packageWeightLabel}
            </span>
          </div>

          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#192B46]">
                  {bonusCalc.eligible
                    ? `Con bono ${bonusCalc.appliedCode}`
                    : unitsPerPack >= 10
                      ? "Tarifa Caja Mayorista"
                      : "Precio Empaque"}
                </span>
                {bonusCalc.eligible && promoCycle.isActive && (
                  <span className="inline-flex items-center rounded-full bg-[#B94417] px-2 py-0.5 text-[10px] font-extrabold text-white">
                    -{bonusCalc.discountPercent}%
                  </span>
                )}
              </div>
              {struckReferenceCop > displayFinalPriceCop ? (
                <p className="mt-0.5 text-[11px] text-[#273447]">
                  {bonusCalc.eligible ? "Sin bono:" : "Antes:"}{" "}
                  <span className="font-mono font-semibold line-through tabular-nums">
                    {formatCop(struckReferenceCop)}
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
                {formatCop(displayFinalPriceCop)}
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
              aria-label={`${primaryActionLabel}: ${product.title} (${activeVariant?.title ?? ""})`}
              className="btn btn-primary h-11 min-h-11 w-full justify-center px-3 text-xs"
            >
              {added ? (
                <>
                  <CheckIcon size={14} />
                  <span>{addedConfirmationLabel}</span>
                </>
              ) : !isAvailable ? (
                <span>Agotado</span>
              ) : (
                <>
                  <PlusIcon size={13} />
                  <span>{adding ? "Agregando…" : primaryActionLabel}</span>
                </>
              )}
            </button>

            <Link
              href={productHref}
              className="btn btn-secondary h-11 min-h-11 w-full justify-center px-3 text-xs"
            >
              <span>Ver ficha</span>
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
