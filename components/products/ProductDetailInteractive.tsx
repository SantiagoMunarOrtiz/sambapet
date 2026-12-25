"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { trackStorefrontTelemetryAction } from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { SAMBAPET_CONSENT_KEY } from "@/components/layout/ShopifyAnalytics";
import { ProductImageGallery } from "@/components/products/ProductImageGallery";
import {
  SAMBA_PET_FOOD_FINDER_CATALOG,
  useSambaPetExperience,
} from "@/components/storefront/SambaPetExperienceProvider";
import {
  CheckIcon,
  MinusIcon,
  PlusIcon,
  StarIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import type { Product, ProductVariant } from "@/lib/shopify/types";
import {
  calculateSambaPetBonusPrice,
  cn,
  describePresentationCtaLabel,
  formatCop,
  formatMoney,
  getSambaPetPromoCycleState,
} from "@/lib/utils";
import { site } from "@/lib/utils/site";

export interface ProductDetailInteractiveProps {
  product: Product;
  lineProducts?: Product[];
  businessLineLabel: string;
  isEcological: boolean;
  cardBg: string;
  ratingSummary: {
    rating: number;
    count: number;
    verifiedCount?: number;
    badge: string;
  };
  crossSellProduct?: Product | null;
  children?: React.ReactNode;
}

function formatWeightKgOrGrams(grams: number): string {
  if (grams >= 1000) {
    const kg = Math.round((grams / 1000) * 100) / 100;
    return `${String(kg).replace(".", ",")} kg`;
  }
  return `${Math.round(grams)} g`;
}

/**
 * SAMBA PET — Ficha Interactiva de Producto (Claridad en 5 Segundos + Cero Re-Renders por Segundo):
 * - Sincroniza URL (`?sku=`), foto, SKU, contenido neto, bolsas físicas, precio COP, `$/kg`, barra fija,
 *   carrito y checkout desde la misma variante seleccionada (incluyendo recarga y botón Atrás).
 * - Oculta automáticamente la barra fija inferior cuando el botón principal es visible, hay un diálogo abierto,
 *   se muestra el aviso de cookies o el teclado está activo.
 */
export function ProductDetailInteractive({
  product: initialProduct,
  lineProducts = [],
  businessLineLabel,
  cardBg: initialCardBg,
  ratingSummary: initialRatingSummary,
  crossSellProduct,
  children,
}: ProductDetailInteractiveProps) {
  const router = useRouter();
  const { addItem, isOpen: isCartOpen } = useCart();
  const {
    isFoodFinderOpen,
    isReviewsOpen,
    openReviewsPanel,
    openDistributorForm,
  } = useSambaPetExperience();

  const desktopSwitcherRailRef = useRef<HTMLDivElement>(null);
  const mobileSwitcherRailRef = useRef<HTMLDivElement>(null);
  const mainPrimaryCtaRef = useRef<HTMLButtonElement>(null);

  const [optimisticSwitch, setOptimisticSwitch] = useState<{
    fromHandle: string;
    target: Product;
  } | null>(null);
  const product =
    optimisticSwitch && optimisticSwitch.fromHandle === initialProduct.handle
      ? optimisticSwitch.target
      : initialProduct;

  const rawBg = product.cardConfig?.backgroundColor || initialCardBg;
  const cardBg =
    rawBg &&
    (rawBg.toUpperCase() === "#FFF8F0" || rawBg.toUpperCase() === "#FFFFFF")
      ? rawBg
      : "#FFF8F0";

  const ratingSummary =
    product.handle === initialProduct.handle
      ? initialRatingSummary
      : {
          rating: product.reviewSummary?.rating ?? 0,
          count: product.reviewSummary?.count ?? 0,
          verifiedCount: product.reviewSummary?.verifiedCount ?? 0,
          badge: initialRatingSummary.badge,
        };

  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product.variants.find((v) => v.availableForSale)?.id ??
      product.variants[0]?.id ??
      "",
  );
  const [retiredSkuNotice, setRetiredSkuNotice] = useState<string | null>(null);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [kitBreakdownOpen, setKitBreakdownOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [added, setAdded] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [sessionCoupon, setSessionCoupon] = useState<string | null>(null);

  // Smart sticky bar visibility trackers
  const [isMainCtaVisible, setIsMainCtaVisible] = useState(true);
  const [cookieBannerVisible, setCookieBannerVisible] = useState(false);
  const [isKeyboardInputFocused, setIsKeyboardInputFocused] = useState(false);

  const syncStateFromLocation = useCallback(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const skuParam = params.get("sku")?.trim().toUpperCase();
      const recompraParam = params.get("recompra") === "1";
      setIsReorderMode(recompraParam);

      if (skuParam) {
        const matched = product.variants.find(
          (v) => (v.sku ?? "").toUpperCase() === skuParam,
        );
        if (matched) {
          setSelectedVariantId(matched.id);
          setRetiredSkuNotice(null);
        } else {
          setRetiredSkuNotice(
            `La presentación solicitada (${skuParam}) fue retirada del catálogo y no está disponible para la venta. Elige una presentación activa antes de continuar.`,
          );
        }
      } else {
        setRetiredSkuNotice(null);
      }

      const savedCoupon = window.sessionStorage.getItem("sambapet_active_coupon_v1");
      if (savedCoupon) {
        setSessionCoupon(savedCoupon.trim().toUpperCase());
      }
    } catch {
      // Non-blocking
    }
  }, [product.variants]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      syncStateFromLocation();
    });
    const onPopState = () => syncStateFromLocation();
    const onCouponChange = (ev: Event) => {
      const custom = ev as CustomEvent<string>;
      setSessionCoupon(custom.detail ? custom.detail.trim().toUpperCase() : null);
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("sambapet-coupon-change", onCouponChange);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("sambapet-coupon-change", onCouponChange);
    };
  }, [syncStateFromLocation]);

  // Observe main primary CTA visibility, cookie consent banner, and input focus
  useEffect(() => {
    const syncConsent = () => {
      try {
        const val = window.localStorage.getItem(SAMBAPET_CONSENT_KEY);
        setCookieBannerVisible(val !== "granted" && val !== "denied");
      } catch {
        setCookieBannerVisible(false);
      }
    };
    syncConsent();
    window.addEventListener("sambapet-consent-change", syncConsent);

    const onFocusIn = (e: FocusEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        setIsKeyboardInputFocused(true);
      }
    };
    const onFocusOut = () => {
      setIsKeyboardInputFocused(false);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);

    const ctaEl = mainPrimaryCtaRef.current;
    let io: IntersectionObserver | null = null;
    if (ctaEl && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) setIsMainCtaVisible(entry.isIntersecting);
        },
        { threshold: 0.25 },
      );
      io.observe(ctaEl);
    }

    return () => {
      window.removeEventListener("sambapet-consent-change", syncConsent);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      io?.disconnect();
    };
  }, [product.handle]);

  const selectVariantWithUrlSync = (variant: ProductVariant) => {
    setSelectedVariantId(variant.id);
    setRetiredSkuNotice(null);
    setCartError(null);
    try {
      const url = new URL(window.location.href);
      if (variant.sku) {
        url.searchParams.set("sku", variant.sku);
      } else {
        url.searchParams.delete("sku");
      }
      window.history.pushState({ sku: variant.sku }, "", url.pathname + url.search);
    } catch {
      // Ignore history API error
    }
  };

  const scrollSwitcherRail = (
    ref: React.RefObject<HTMLDivElement | null>,
    dir: -1 | 1,
  ) => {
    ref.current?.scrollBy({ left: dir * 260, behavior: "smooth" });
  };

  const selectedVariant: ProductVariant | undefined =
    product.variants.find((v) => v.id === selectedVariantId) ??
    product.variants[0];

  const isBundleProduct =
    product.handle === "kit-entrenamiento-y-nutricion-perros-samba-pet" ||
    (selectedVariant?.sku ?? "").toUpperCase().startsWith("KIT-");

  const availableQty =
    selectedVariant?.availableQuantity ?? product.totalAvailableStock ?? 0;
  const isAvailable =
    !retiredSkuNotice &&
    Boolean(selectedVariant?.availableForSale) &&
    (availableQty > 0 || product.availableForSale);

  const unitPriceNum = Number(
    selectedVariant?.price.amount ?? product.priceRange.minVariantPrice.amount ?? 0,
  );
  const compareAtNum = Number(selectedVariant?.compareAtPrice?.amount ?? 0);

  const promoCycle = getSambaPetPromoCycleState();
  const bonusCalc = calculateSambaPetBonusPrice({
    basePriceCop: unitPriceNum,
    sku: selectedVariant?.sku,
    variantTitle: selectedVariant?.title,
    unitsPerPack: selectedVariant?.unitsPerPack,
    couponCode: sessionCoupon,
  });

  const effectiveUnitPriceCop = bonusCalc.finalPriceCop;
  const struckUnitPriceCop = bonusCalc.eligible
    ? unitPriceNum
    : compareAtNum > unitPriceNum
      ? compareAtNum
      : 0;

  const unitsPerPack = Math.max(1, selectedVariant?.unitsPerPack ?? 1);
  const totalPhysicalUnitsSelected = quantity * unitsPerPack;

  const catalogFinderMeta = SAMBA_PET_FOOD_FINDER_CATALOG.find(
    (c) => c.handle === product.handle,
  );
  const variantFinderMeta =
    catalogFinderMeta?.variants.find(
      (v) => v.id === selectedVariant?.id || v.sku === selectedVariant?.sku,
    ) ?? catalogFinderMeta?.variants[0];

  const singleUnitBaseVar = product.variants.find(
    (v) => Math.max(1, v.unitsPerPack ?? 1) === 1,
  );
  const singleBagFinderMeta = catalogFinderMeta?.variants.find(
    (v) => v.unitsPerPack === 1,
  );

  const singleBagWeightGrams = singleBagFinderMeta
    ? singleBagFinderMeta.weightGrams
    : product.handle.includes("galletas")
      ? 200
      : product.handle.includes("pouch-dispensador")
        ? 500
        : 1000;

  const variantWeightGrams = variantFinderMeta
    ? variantFinderMeta.weightGrams
    : isBundleProduct
      ? 1400
      : singleBagWeightGrams * unitsPerPack;

  const packageWeightLabel =
    variantFinderMeta?.weightLabel ?? formatWeightKgOrGrams(variantWeightGrams);
  const totalSelectedNetWeightLabel = formatWeightKgOrGrams(
    variantWeightGrams * quantity,
  );

  const weightKgDivisor = Math.max(0.05, variantWeightGrams / 1000);
  const pricePerKiloCop = Math.round(effectiveUnitPriceCop / weightKgDivisor);

  // Honest savings calculation: ONLY compare against buying `unitsPerPack` single bags of the SAME reference & channel
  const validPackSavingsCop = useMemo(() => {
    if (unitsPerPack <= 1 || isBundleProduct || !singleUnitBaseVar) return 0;
    const singleBaseNum = Number(singleUnitBaseVar.price.amount) || 0;
    if (singleBaseNum <= 0) return 0;
    const singleWithSamePromo = calculateSambaPetBonusPrice({
      basePriceCop: singleBaseNum,
      sku: singleUnitBaseVar.sku,
      variantTitle: singleUnitBaseVar.title,
      unitsPerPack: 1,
      couponCode: sessionCoupon,
    }).finalPriceCop;
    const separateTotal = singleWithSamePromo * unitsPerPack;
    return separateTotal > effectiveUnitPriceCop
      ? separateTotal - effectiveUnitPriceCop
      : 0;
  }, [unitsPerPack, isBundleProduct, singleUnitBaseVar, sessionCoupon, effectiveUnitPriceCop]);

  const effectiveReviewCount = ratingSummary.count ?? 0;
  const effectiveRating = effectiveReviewCount > 0 ? ratingSummary.rating : 0;
  const totalLineCop = effectiveUnitPriceCop * quantity;

  const primaryCtaText =
    isBundleProduct && !kitBreakdownOpen
      ? "Ver qué incluye"
      : describePresentationCtaLabel({
          unitsPerPack,
          isBundle: isBundleProduct,
          isReorder: isReorderMode,
          variantTitle: selectedVariant?.title,
        });

  const addedConfirmationText =
    unitsPerPack > 1
      ? `✓ ${quantity} ${quantity === 1 ? "empaque agregado" : "empaques agregados"} (${totalPhysicalUnitsSelected} bolsas)`
      : `✓ ${quantity} ${quantity === 1 ? "bolsa agregada" : "bolsas agregadas"} al carrito`;

  const emitTelemetry = (
    eventType:
      | "PRODUCT_VIEW"
      | "ADD_TO_CART"
      | "BEGIN_CHECKOUT"
      | "MERCADOLIBRE_CLICK"
      | "WHATSAPP_CLICK",
  ) => {
    try {
      if (typeof window === "undefined") return;
      let sid = window.sessionStorage.getItem("sambapet_pseudo_session");
      if (!sid) {
        sid = `s-${Math.random().toString(36).slice(2, 11)}-${Date.now()}`;
        window.sessionStorage.setItem("sambapet_pseudo_session", sid);
      }
      const params = new URLSearchParams(window.location.search);
      const w = window.innerWidth;
      const deviceType = w < 640 ? "MOBILE" : w < 1024 ? "TABLET" : "DESKTOP";
      void trackStorefrontTelemetryAction({
        sessionHash: sid,
        eventType,
        productId: product.id,
        productHandle: product.handle,
        productTitle: product.title,
        utmSource: params.get("utm_source"),
        utmMedium: params.get("utm_medium"),
        utmCampaign: params.get("utm_campaign"),
        deviceType,
      });
    } catch {
      // Telemetry is non-blocking
    }
  };

  useEffect(() => {
    emitTelemetry("PRODUCT_VIEW");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.handle]);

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

  const handleAddToCart = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isBundleProduct && !kitBreakdownOpen) {
      setKitBreakdownOpen(true);
      return;
    }
    if (!selectedVariant || !isAvailable || adding || buyingNow) return;
    setCartError(null);
    persistActiveCampaignInSession();
    setAdding(true);
    const ok = await addItem(selectedVariant.id, quantity);
    setAdding(false);
    if (ok) {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1900);
      emitTelemetry("ADD_TO_CART");
    } else {
      setCartError(
        "No fue posible agregar esa cantidad por límite de existencias compartidas en planta. Ajusta la cantidad e inténtalo de nuevo.",
      );
    }
  };

  const handleBuyNow = async () => {
    if (!selectedVariant || !isAvailable || adding || buyingNow) return;
    setCartError(null);
    persistActiveCampaignInSession();
    setBuyingNow(true);
    const ok = await addItem(selectedVariant.id, quantity);
    setBuyingNow(false);
    if (ok) {
      emitTelemetry("BEGIN_CHECKOUT");
      router.push("/checkout");
    } else {
      setCartError(
        "Existencias compartidas insuficientes para esa combinación de presentaciones.",
      );
    }
  };

  const renderProductSwitcherCarousel = (
    railRef: React.RefObject<HTMLDivElement | null>,
    wrapperClassName: string,
    testId: string,
  ) => {
    if (lineProducts.length <= 1) return null;
    return (
      <div
        data-testid={testId}
        className={cn(
          "rounded-2xl border border-[#192B46]/15 bg-white p-3 shadow-2xs sm:p-3.5",
          wrapperClassName,
        )}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#192B46]">
            Otras referencias Samba Pet ({lineProducts.length})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollSwitcherRail(railRef, -1)}
              aria-label="Deslizar referencias a la izquierda"
              className="grid size-7 place-items-center rounded-full border border-[#192B46]/15 bg-[#FFF8F0] text-xs font-bold text-[#192B46] hover:border-[#B94417]"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => scrollSwitcherRail(railRef, 1)}
              aria-label="Deslizar referencias a la derecha"
              className="grid size-7 place-items-center rounded-full border border-[#192B46]/15 bg-[#FFF8F0] text-xs font-bold text-[#192B46] hover:border-[#B94417]"
            >
              ›
            </button>
          </div>
        </div>

        <div
          ref={railRef}
          className="no-scrollbar flex snap-x snap-mandatory items-stretch gap-2.5 overflow-x-auto pb-1"
          role="navigation"
          aria-label="Cambiar entre alimentos de Samba Pet"
        >
          {lineProducts.map((item) => {
            const isCurrentProduct = item.handle === product.handle;
            const thumbUrl =
              item.featuredImage?.url ??
              item.images[0]?.url ??
              "/images/products/IMG_7046.webp";
            const itemMinPrice = Number(item.priceRange.minVariantPrice.amount) || 0;
            const itemFirstVar = item.variants[0];
            const itemBonus = calculateSambaPetBonusPrice({
              basePriceCop: itemMinPrice,
              sku: itemFirstVar?.sku,
              variantTitle: itemFirstVar?.title,
              unitsPerPack: itemFirstVar?.unitsPerPack,
              couponCode: sessionCoupon,
            });
            return (
              <Link
                key={item.id}
                href={`/products/${item.handle}`}
                onClick={(e) => {
                  if (item.handle !== product.handle) {
                    e.preventDefault();
                    setOptimisticSwitch({
                      fromHandle: initialProduct.handle,
                      target: item,
                    });
                    const nextVar =
                      item.variants.find((v) => v.availableForSale) ??
                      item.variants[0];
                    setSelectedVariantId(nextVar?.id ?? "");
                    setRetiredSkuNotice(null);
                    setKitBreakdownOpen(false);
                    setQuantity(1);
                    try {
                      const nextUrl = nextVar?.sku
                        ? `/products/${item.handle}?sku=${encodeURIComponent(nextVar.sku)}`
                        : `/products/${item.handle}`;
                      window.history.pushState(null, "", nextUrl);
                    } catch {
                      // Ignore history error
                    }
                  }
                }}
                aria-current={isCurrentProduct ? "page" : undefined}
                className={cn(
                  "flex w-[225px] shrink-0 snap-start items-center gap-2.5 rounded-xl border p-2 transition-colors sm:w-[250px]",
                  isCurrentProduct
                    ? "border-[#192B46] bg-[#FFF8F0] ring-2 ring-[#192B46]/15"
                    : "border-[#192B46]/12 bg-white hover:border-[#B94417]/45",
                )}
              >
                <div className="relative aspect-square size-12 shrink-0 overflow-hidden rounded-lg border border-[#192B46]/10 bg-[#FFF8F0] p-0.5">
                  <Image
                    src={thumbUrl}
                    alt={item.title}
                    width={96}
                    height={96}
                    sizes="48px"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "line-clamp-2 text-xs font-bold leading-tight",
                      isCurrentProduct ? "text-[#B94417]" : "text-[#192B46]",
                    )}
                  >
                    {item.title}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] font-bold tabular-nums text-[#273447]">
                    {itemBonus.eligible
                      ? formatCop(itemBonus.finalPriceCop)
                      : formatMoney(item.priceRange.minVariantPrice)}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    );
  };

  const shouldShowStickyMobileBar =
    !isMainCtaVisible &&
    !isFoodFinderOpen &&
    !isReviewsOpen &&
    !isCartOpen &&
    !cookieBannerVisible &&
    !isKeyboardInputFocused;

  return (
    <>
      {/* Layout Principal en Escritorio (1280x720 visible sin recortar) y Celular (5 segundos) */}
      <div className="mt-2 grid items-start gap-5 md:mt-4 md:grid-cols-12 md:gap-7 lg:gap-10">
        {/* Izquierda: Foto Real del Empaque + Miniaturas */}
        <div className="w-full min-w-0 md:sticky md:top-20 md:col-span-6 lg:col-span-6">
          <ProductImageGallery
            images={product.images}
            productTitle={product.title}
            backgroundColor={cardBg}
            externalActiveImageUrl={selectedVariant?.image?.url ?? null}
          />
        </div>

        {/* Derecha: Decisión de Compra Clara en 5 Segundos */}
        <div className="w-full min-w-0 md:col-span-6 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#192B46] px-2.5 py-0.5 text-xs font-bold text-white">
              <span>{product.category || businessLineLabel}</span>
            </span>

            <span
              data-testid="pdp-active-sku"
              className="rounded-full border border-[#192B46]/20 bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#192B46]"
            >
              SKU: {selectedVariant?.sku ?? product.reference ?? "SAMBA"}
            </span>

            <span
              data-testid="pdp-stock-badge"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold",
                !isAvailable
                  ? "bg-red-100 text-red-800"
                  : availableQty <= 15
                    ? "bg-[#E2A856]/30 text-[#4B2417]"
                    : "bg-white text-[#192B46] ring-1 ring-[#192B46]/15",
              )}
            >
              <span>
                {!isAvailable
                  ? "Agotado"
                  : `${availableQty} ${
                      unitsPerPack > 1
                        ? `cajas/packs disp. (${availableQty * unitsPerPack} bolsas)`
                        : "bolsas disponibles"
                    }`}
              </span>
            </span>
          </div>

          <h1 className="display-m mt-2 text-[#192B46]">{product.title}</h1>

          {/* Único acceso limpio a reseñas de este alimento (cero estrellas duplicadas, cero reseñas inventadas) */}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="pdp-verified-rating-summary"
              onClick={() => openReviewsPanel(product.handle, product.title)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#192B46]/18 bg-white px-3 py-1 text-xs font-semibold text-[#192B46] transition-colors hover:border-[#B94417] hover:text-[#B94417]"
            >
              {effectiveReviewCount > 0 ? (
                <>
                  <span className="flex items-center gap-0.5 text-[#E2A856]">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <StarIcon
                        key={n}
                        size={12}
                        filled={n <= Math.round(effectiveRating)}
                      />
                    ))}
                  </span>
                  <strong className="font-mono text-xs text-[#192B46]">
                    {effectiveRating.toFixed(1)}
                  </strong>
                  <span className="underline">
                    ({effectiveReviewCount}{" "}
                    {effectiveReviewCount === 1 ? "reseña" : "reseñas"})
                  </span>
                </>
              ) : (
                <span className="text-xs text-[#273447] underline">
                  Aún no hay reseñas de este producto
                </span>
              )}
            </button>
          </div>

          {retiredSkuNotice && (
            <div
              role="alert"
              data-testid="pdp-retired-sku-alert"
              className="mt-3 rounded-2xl border border-red-300 bg-red-50 p-3.5 text-xs font-semibold text-red-900"
            >
              {retiredSkuNotice}
            </div>
          )}

          {/* Formulario Principal de Compra */}
          <form onSubmit={handleAddToCart} className="mt-3.5 space-y-3.5 border-t border-line pt-3.5">
            {/* Tarjeta Limpia de Presentación, Peso Neto, Precio Final en COP y $/kg (Máximo 1 promoción activa, cero temporizadores) */}
            <div className="rounded-2xl border border-[#192B46]/15 bg-white p-3.5 shadow-2xs sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div>
                  <span className="block text-xs font-bold text-[#273447]">
                    {unitsPerPack > 1
                      ? `Caja / Pack de ${unitsPerPack} bolsas × ${formatWeightKgOrGrams(singleBagWeightGrams)} · ${formatWeightKgOrGrams(variantWeightGrams)} netos`
                      : isBundleProduct
                        ? "Combo de 3 bolsas físicas · 1,4 kg netos totales"
                        : `Bolsa individual · Contenido neto ${formatWeightKgOrGrams(variantWeightGrams)}`}
                  </span>

                  <div className="mt-1 flex flex-wrap items-baseline gap-2">
                    <p
                      data-testid="pdp-active-price"
                      className="display-m tabular-nums text-[#192B46]"
                    >
                      {formatCop(effectiveUnitPriceCop)}
                    </p>
                    {struckUnitPriceCop > effectiveUnitPriceCop && (
                      <span className="font-mono text-xs text-[#273447] line-through tabular-nums">
                        {formatCop(struckUnitPriceCop)}
                      </span>
                    )}
                    {bonusCalc.eligible && promoCycle.isActive && (
                      <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#B94417] ring-1 ring-[#B94417]/25">
                        -{bonusCalc.discountPercent}% · {bonusCalc.appliedCode}
                      </span>
                    )}
                  </div>

                  {validPackSavingsCop > 0 && (
                    <p className="mt-1 text-xs font-semibold text-emerald-800">
                      Ahorras {formatCop(validPackSavingsCop)} frente a comprar{" "}
                      {unitsPerPack} bolsas individuales por separado.
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[#192B46]/12 bg-[#FFF8F0] px-3 py-2 text-right">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#273447]">
                    Precio por kilo
                  </span>
                  <span
                    data-testid="pdp-price-per-kilo"
                    className="block font-mono text-xs font-extrabold text-[#B94417] sm:text-sm"
                  >
                    ${pricePerKiloCop.toLocaleString("es-CO")} COP / kg
                  </span>
                  <span className="block font-mono text-[11px] font-semibold text-[#192B46]">
                    {quantity}{" "}
                    {unitsPerPack > 1
                      ? quantity === 1
                        ? "empaque"
                        : "empaques"
                      : quantity === 1
                        ? "bolsa"
                        : "bolsas"}{" "}
                    = {totalPhysicalUnitsSelected}{" "}
                    {totalPhysicalUnitsSelected === 1 ? "bolsa física" : "bolsas físicas"} (
                    {totalSelectedNetWeightLabel})
                  </span>
                </div>
              </div>

              {/* Desglose explícito de referencias, pesos y cantidades para Paquete o Kit */}
              {isBundleProduct && (
                <div className="mt-3 rounded-xl border border-[#192B46]/12 bg-[#FFF8F0] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[#192B46]">
                      Contenido real del paquete (1,4 kg netos):
                    </strong>
                    <button
                      type="button"
                      onClick={() => setKitBreakdownOpen((v) => !v)}
                      className="font-bold text-[#B94417] underline"
                    >
                      {kitBreakdownOpen ? "Ocultar detalle" : "Ver qué incluye"}
                    </button>
                  </div>
                  {kitBreakdownOpen && (
                    <ul
                      data-testid="pdp-kit-breakdown"
                      className="mt-2 space-y-1 text-[#273447]"
                    >
                      <li>
                        • <strong>1 × Bolsa Alimento Seco Horneado (1 kg)</strong> — SKU{" "}
                        <code className="font-mono">ALI-001-UND</code> (croqueta 14 mm).
                      </li>
                      <li>
                        • <strong>2 × Bolsas Galletas de Hígado Horneadas (2 × 200 g = 400 g)</strong>{" "}
                        — SKU <code className="font-mono">SNK-001-UND</code>.
                      </li>
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Selector de Presentaciones con Indicador Visible ("✓ Seleccionada") + Sincronización URL ?sku= */}
            {product.variants.length > 1 && (
              <fieldset className="space-y-1.5">
                <legend className="text-xs font-bold uppercase tracking-wider text-[#192B46]">
                  Presentación ({product.variants.length} opciones):
                </legend>
                <div className="grid grid-cols-1 gap-2">
                  {product.variants.map((variant) => {
                    const active = variant.id === selectedVariant?.id && !retiredSkuNotice;
                    const varQty =
                      variant.availableQuantity ?? product.totalAvailableStock ?? 0;
                    const varAvail = variant.availableForSale && varQty > 0;
                    const varPack = Math.max(1, variant.unitsPerPack ?? 1);
                    const varBasePrice = Number(variant.price.amount) || 0;
                    const varBonus = calculateSambaPetBonusPrice({
                      basePriceCop: varBasePrice,
                      sku: variant.sku,
                      variantTitle: variant.title,
                      unitsPerPack: variant.unitsPerPack,
                      couponCode: sessionCoupon,
                    });
                    const varMeta = catalogFinderMeta?.variants.find(
                      (m) => m.id === variant.id || m.sku === variant.sku,
                    );
                    const varWeightGrams = varMeta
                      ? varMeta.weightGrams
                      : singleBagWeightGrams * varPack;

                    return (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={!varAvail}
                        onClick={() => selectVariantWithUrlSync(variant)}
                        aria-pressed={active}
                        data-variant-sku={variant.sku ?? ""}
                        className={cn(
                          "flex w-full items-start justify-between gap-3 rounded-xl border p-2.5 text-left transition-colors sm:p-3",
                          active
                            ? "border-[#192B46] bg-[#192B46] text-white ring-2 ring-[#192B46]/20"
                            : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]",
                          !varAvail && "cursor-not-allowed opacity-45",
                        )}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <span
                            aria-hidden
                            className={cn(
                              "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border text-[10px] font-bold",
                              active
                                ? "border-white bg-white text-[#192B46]"
                                : "border-[#192B46] bg-white text-transparent",
                            )}
                          >
                            ●
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-1.5 text-xs font-bold leading-snug sm:text-sm">
                              <span>{variant.title}</span>
                              {active && (
                                <span className="rounded bg-[#B94417] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                                  ✓ Elegida
                                </span>
                              )}
                              {!varAvail && (
                                <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-800">
                                  Agotado
                                </span>
                              )}
                            </span>
                            <span
                              className={cn(
                                "mt-0.5 block font-mono text-[11px]",
                                active ? "text-[#E2A856]" : "text-[#273447]",
                              )}
                            >
                              SKU: {variant.sku} ·{" "}
                              {varPack > 1
                                ? `${varPack} bolsas (${formatWeightKgOrGrams(varWeightGrams)})`
                                : `1 bolsa (${formatWeightKgOrGrams(varWeightGrams)})`}{" "}
                              · {varQty} disp.
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <span className="block font-mono text-xs font-extrabold tabular-nums sm:text-sm">
                            {formatCop(varBonus.finalPriceCop)}
                          </span>
                          <span
                            className={cn(
                              "block font-mono text-[10px] tabular-nums",
                              active ? "text-white/80" : "text-[#273447]",
                            )}
                          >
                            $
                            {Math.round(
                              varBonus.finalPriceCop / Math.max(0.05, varWeightGrams / 1000),
                            ).toLocaleString("es-CO")}
                            /kg
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {cartError && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-900"
              >
                {cartError}
              </div>
            )}

            {/* Cantidad + Una Acción Principal Dominante (#B94417) + Secundarias Claras */}
            <div className="space-y-2.5 lg:pr-14">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="inline-flex h-12 items-center justify-between rounded-full border border-[#192B46]/20 bg-white px-2 sm:w-36">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="grid size-9 place-items-center rounded-full text-[#192B46] hover:bg-[#192B46]/5"
                    aria-label="Disminuir cantidad"
                  >
                    <MinusIcon />
                  </button>
                  <span
                    className="w-8 text-center text-sm font-bold tabular-nums text-[#192B46]"
                    aria-live="polite"
                  >
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) => Math.min(Math.max(1, availableQty), q + 1))
                    }
                    className="grid size-9 place-items-center rounded-full text-[#192B46] hover:bg-[#192B46]/5"
                    aria-label="Aumentar cantidad"
                  >
                    <PlusIcon />
                  </button>
                </div>

                <button
                  ref={mainPrimaryCtaRef}
                  type="submit"
                  data-testid="pdp-primary-add-btn"
                  disabled={!isAvailable || adding || buyingNow}
                  className="btn btn-primary h-12 flex-1 justify-center text-sm font-bold"
                >
                  {!isAvailable ? (
                    "Agotado"
                  ) : added ? (
                    <>
                      <CheckIcon size={16} />
                      <span>{addedConfirmationText}</span>
                    </>
                  ) : adding ? (
                    "Agregando…"
                  ) : (
                    `${primaryCtaText} · ${formatCop(totalLineCop)}`
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleBuyNow}
                  disabled={!isAvailable || adding || buyingNow}
                  className="btn btn-secondary h-10 w-full justify-center text-xs font-bold"
                >
                  {buyingNow ? "Abriendo checkout…" : "Comprar ahora"}
                </button>

                <button
                  type="button"
                  onClick={openDistributorForm}
                  className="btn btn-ghost h-10 w-full justify-center text-xs font-bold"
                >
                  Solicitar cotización mayorista
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#192B46]/12 bg-[#FFF8F0] p-3.5 text-xs text-[#192B46]">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#B94417]">
                <span className="inline-flex items-center gap-1.5">
                  <VerifiedBadgeIcon size={14} />
                  <span>Planta Oficial · {site.legalName}</span>
                </span>
                <span className="rounded-full bg-[#192B46] px-2 py-0.5 text-[10px] font-bold text-white">
                  NIT {site.nit}
                </span>
              </div>
              <p className="mt-1.5 text-[#273447]">
                Recibirás: <strong>{selectedVariant?.title}</strong> ({totalPhysicalUnitsSelected}{" "}
                {totalPhysicalUnitsSelected === 1 ? "bolsa física" : "bolsas físicas"} ·{" "}
                {totalSelectedNetWeightLabel} netos). Envío gratis pagando en línea con Wompi o Mercado Pago.
              </p>
            </div>
          </form>

          {renderProductSwitcherCarousel(
            mobileSwitcherRailRef,
            "mt-5 md:hidden",
            "product-switcher-slide-mobile",
          )}
          {renderProductSwitcherCarousel(
            desktopSwitcherRailRef,
            "mt-5 hidden md:block",
            "product-switcher-slide",
          )}

          {crossSellProduct && (
            <div className="mt-5 rounded-2xl border border-[#192B46]/15 bg-white p-4 shadow-2xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#B94417]">
                Complementa su alimentación
              </p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {crossSellProduct.featuredImage && (
                    <div className="relative aspect-square size-12 shrink-0 overflow-hidden rounded-xl border border-[#192B46]/10 bg-[#FFF8F0] p-1">
                      <Image
                        src={crossSellProduct.featuredImage.url}
                        alt={crossSellProduct.title}
                        width={96}
                        height={96}
                        sizes="48px"
                        className="h-full w-full object-contain"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/products/${crossSellProduct.handle}`}
                      className="line-clamp-2 text-xs font-bold leading-snug text-[#192B46] hover:text-[#B94417]"
                    >
                      {crossSellProduct.title}
                    </Link>
                    <span className="mt-0.5 block font-mono text-xs font-bold text-[#B94417]">
                      {formatMoney(crossSellProduct.priceRange.minVariantPrice)}
                    </span>
                  </div>
                </div>
                <Link
                  href={`/products/${crossSellProduct.handle}`}
                  className="shrink-0 rounded-xl border border-[#192B46]/25 bg-[#FFF8F0] px-3 py-1.5 text-xs font-bold text-[#192B46] hover:bg-[#192B46] hover:text-white"
                >
                  Elegir presentación
                </Link>
              </div>
            </div>
          )}

          {children}
        </div>
      </div>

      {/* Barra Fija Inferior en Celular: Se oculta cuando se ve el CTA principal, hay un diálogo abierto, aviso de cookies o teclado */}
      {shouldShowStickyMobileBar && (
        <div
          data-testid="mobile-sticky-purchase-bar"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[#192B46]/15 bg-white/98 px-3.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-8px_24px_rgba(25,43,70,0.12)] lg:hidden"
        >
          <div className="mx-auto flex max-w-lg items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <p className="line-clamp-1 text-[11px] font-bold leading-tight text-[#192B46]">
                {selectedVariant?.title ?? product.title}
              </p>
              <p className="font-mono text-xs font-extrabold tabular-nums text-[#B94417]">
                {formatCop(totalLineCop)} · {totalSelectedNetWeightLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleAddToCart()}
              disabled={!isAvailable || adding || buyingNow}
              className="btn btn-primary h-10 min-h-10 shrink-0 px-4 text-xs"
            >
              {added ? addedConfirmationText : adding ? "Agregando…" : primaryCtaText}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
