"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { trackStorefrontTelemetryAction } from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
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
import { cn, formatMoney } from "@/lib/utils";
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

/**
 * SAMBA PET — Ficha Interactiva de Producto para Perros:
 * - Muestra fotos autorizadas, SKU, precio COP, existencias en tiempo real, variantes y unidades por presentación.
 * - Explica qué medir en el perro (en cm y kg) si el artículo tiene talla o porción.
 * - Indica cuántas unidades contiene cuando se vende por caja.
 * - Inicia en 0 reseñas para cada SKU nuevo hasta recibir opiniones de sus compradores.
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
  const { addItem } = useCart();
  const { openReviewsPanel, openDistributorForm, reviews: globalReviews } =
    useSambaPetExperience();
  const switcherRailRef = useRef<HTMLDivElement>(null);

  const [optimisticSwitch, setOptimisticSwitch] = useState<{
    fromHandle: string;
    target: Product;
  } | null>(null);
  const product =
    optimisticSwitch && optimisticSwitch.fromHandle === initialProduct.handle
      ? optimisticSwitch.target
      : initialProduct;
  const cardBg = product.cardConfig?.backgroundColor || initialCardBg || "#FFF8F0";
  const ratingSummary =
    product.handle === initialProduct.handle && initialRatingSummary.count > 0
      ? initialRatingSummary
      : {
          rating: product.reviewSummary?.rating ?? initialRatingSummary.rating,
          count: product.reviewSummary?.count ?? initialRatingSummary.count,
          verifiedCount:
            product.reviewSummary?.verifiedCount ?? initialRatingSummary.verifiedCount,
          badge: initialRatingSummary.badge,
        };

  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product.variants.find((v) => v.availableForSale)?.id ??
      product.variants[0]?.id ??
      "",
  );
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    for (const item of lineProducts) {
      if (item.handle !== product.handle) {
        router.prefetch(`/products/${item.handle}`);
      }
    }
  }, [lineProducts, product.handle, router]);

  const scrollSwitcherRail = (dir: -1 | 1) => {
    const rail = switcherRailRef.current;
    if (!rail) return;
    rail.scrollBy({ left: dir * 260, behavior: "smooth" });
  };

  const selectedVariant: ProductVariant | undefined =
    product.variants.find((v) => v.id === selectedVariantId) ??
    product.variants[0];

  const availableQty =
    selectedVariant?.availableQuantity ?? product.totalAvailableStock ?? 0;
  const isAvailable =
    Boolean(selectedVariant?.availableForSale) &&
    (availableQty > 0 || product.availableForSale);

  const unitPriceNum = Number(
    selectedVariant?.price.amount ?? product.priceRange.minVariantPrice.amount ?? 0,
  );
  const compareAtNum = Number(selectedVariant?.compareAtPrice?.amount ?? 0);
  const hasSavings = compareAtNum > unitPriceNum && unitPriceNum > 0;
  const savingsCop = hasSavings ? compareAtNum - unitPriceNum : 0;
  const savingsPercent = hasSavings
    ? Math.round((savingsCop / compareAtNum) * 100)
    : 0;

  const unitsPerPack = selectedVariant?.unitsPerPack ?? 1;
  const totalPhysicalUnitsSelected = quantity * unitsPerPack;

  const catalogFinderMeta = SAMBA_PET_FOOD_FINDER_CATALOG.find(
    (c) => c.handle === product.handle,
  );
  const variantFinderMeta =
    catalogFinderMeta?.variants.find(
      (v) => v.id === selectedVariant?.id || v.sku === selectedVariant?.sku,
    ) ?? catalogFinderMeta?.variants[0];

  const packageWeightLabel =
    variantFinderMeta?.weightLabel ??
    (product.handle.includes("galletas")
      ? `${200 * unitsPerPack} g`
      : `${unitsPerPack} kg`);
  const pricePerKiloCop =
    variantFinderMeta?.pricePerKiloCop ??
    Math.round(
      unitPriceNum /
        (product.handle.includes("galletas") ? 0.2 * unitsPerPack : unitsPerPack),
    );

  const productReviewsCount = globalReviews.filter(
    (r) => r.productHandle === product.handle,
  ).length;
  const effectiveVerifiedCount = Math.max(
    ratingSummary.verifiedCount ?? 0,
    productReviewsCount,
  );
  const effectiveRating =
    effectiveVerifiedCount > 0 && ratingSummary.rating > 0
      ? ratingSummary.rating
      : effectiveVerifiedCount > 0
        ? 5.0
        : 0;

  const currencyCode =
    selectedVariant?.price.currencyCode ??
    product.priceRange.minVariantPrice.currencyCode ??
    "COP";

  const totalLineMoney = {
    amount: String(unitPriceNum * quantity),
    currencyCode,
  };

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

  const handleAddToCart = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedVariant || !isAvailable || adding || buyingNow) return;
    setAdding(true);
    const ok = await addItem(selectedVariant.id, quantity);
    setAdding(false);
    if (ok) {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
      emitTelemetry("ADD_TO_CART");
    }
  };

  const handleBuyNow = async () => {
    if (!selectedVariant || !isAvailable || adding || buyingNow) return;
    setBuyingNow(true);
    const ok = await addItem(selectedVariant.id, quantity);
    setBuyingNow(false);
    if (ok) {
      emitTelemetry("BEGIN_CHECKOUT");
      router.push("/checkout");
    }
  };

  return (
    <>
      {/* Riel Deslizable de Selección Rápida de Producto */}
      {lineProducts.length > 1 && (
        <div
          data-testid="product-switcher-slide"
          className="mt-4 rounded-2xl border border-[#192B46]/15 bg-white p-3 shadow-2xs sm:mt-5 sm:p-3.5"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex size-5 items-center justify-center rounded-full bg-[#FFF8F0] text-xs">
                🐾
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#192B46]">
                Catálogo Samba Pet ({lineProducts.length} referencias):
              </span>
            </div>
            <div className="hidden items-center gap-1.5 sm:flex">
              <button
                type="button"
                onClick={() => scrollSwitcherRail(-1)}
                aria-label="Deslizar productos a la izquierda"
                className="grid size-7 place-items-center rounded-full border border-[#192B46]/15 bg-[#FFF8F0] text-xs font-bold text-[#192B46] transition-colors hover:border-[#B94417] hover:bg-[#B94417] hover:text-white"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => scrollSwitcherRail(1)}
                aria-label="Deslizar productos a la derecha"
                className="grid size-7 place-items-center rounded-full border border-[#192B46]/15 bg-[#FFF8F0] text-xs font-bold text-[#192B46] transition-colors hover:border-[#B94417] hover:bg-[#B94417] hover:text-white"
              >
                ›
              </button>
            </div>
          </div>

          <div
            ref={switcherRailRef}
            className="no-scrollbar flex snap-x snap-mandatory items-stretch gap-2.5 overflow-x-auto pb-1"
            role="navigation"
            aria-label="Cambiar entre productos de Samba Pet"
          >
            {lineProducts.map((item) => {
              const isCurrentProduct = item.handle === product.handle;
              const thumbUrl =
                item.featuredImage?.url ??
                item.images[0]?.url ??
                "/images/products/liver-biscuits-1.webp";
              return (
                <Link
                  key={item.id}
                  href={`/products/${item.handle}`}
                  prefetch={true}
                  onClick={(e) => {
                    if (item.handle !== product.handle) {
                      e.preventDefault();
                      setOptimisticSwitch({
                        fromHandle: initialProduct.handle,
                        target: item,
                      });
                      setSelectedVariantId(
                        item.variants.find((v) => v.availableForSale)?.id ??
                          item.variants[0]?.id ??
                          "",
                      );
                      setQuantity(1);
                      try {
                        window.history.pushState(null, "", `/products/${item.handle}`);
                      } catch {
                        // Ignore history error
                      }
                    }
                  }}
                  aria-current={isCurrentProduct ? "page" : undefined}
                  className={cn(
                    "flex w-[225px] shrink-0 snap-start items-center gap-2.5 rounded-xl border p-2 transition-all sm:w-[250px] md:w-[260px]",
                    isCurrentProduct
                      ? "border-[#192B46] bg-[#FFF8F0] ring-2 ring-[#192B46]/15 shadow-2xs"
                      : "border-[#192B46]/12 bg-white hover:border-[#B94417]/45",
                  )}
                >
                  <div className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-[#192B46]/10 bg-[#FFF8F0]">
                    <Image
                      src={thumbUrl}
                      alt={item.title}
                      fill
                      sizes="48px"
                      className="object-cover"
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
                      {formatMoney(item.priceRange.minVariantPrice)}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Layout Principal de 2 Columnas */}
      <div className="mt-5 grid items-start gap-6 sm:mt-6 md:grid-cols-12 md:gap-7 lg:mt-8 lg:gap-12">
        {/* Columna Izquierda: Galería Fotográfica Real */}
        <div className="w-full min-w-0 md:sticky md:top-24 md:col-span-6 lg:static lg:col-span-7">
          <ProductImageGallery
            images={product.images}
            productTitle={product.title}
            backgroundColor={cardBg}
            externalActiveImageUrl={selectedVariant?.image?.url ?? null}
          />
        </div>

        {/* Columna Derecha: Ficha de Compra, SKU, Variantes, Caja/Unidad y Guía Canina */}
        <div className="w-full min-w-0 md:col-span-6 lg:sticky lg:top-28 lg:col-span-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#192B46] px-3 py-1 text-xs font-bold text-white">
              <span aria-hidden>🐾</span>
              <span>{product.category || businessLineLabel}</span>
            </span>

            <span className="rounded-full border border-[#192B46]/20 bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#192B46]">
              SKU: {selectedVariant?.sku ?? product.reference ?? "SAMBA"}
            </span>

            <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-xs font-bold text-[#B94417]">
              {unitsPerPack > 1
                ? `Caja / Pack · Contiene ${unitsPerPack} unidades`
                : "Presentación · 1 unidad"}
            </span>
          </div>

          <h1 className="display-m mt-3 text-[#192B46]">{product.title}</h1>

          {/* Botón Flotante Contextual «★ Reseñas» y Existencias en Vivo */}
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="pdp-verified-rating-summary"
              onClick={() => openReviewsPanel(product.handle, product.title)}
              className="inline-flex items-center gap-2 rounded-full border border-[#192B46]/20 bg-white px-3.5 py-1.5 text-xs font-bold text-[#192B46] shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#B94417] hover:text-[#B94417]"
            >
              <span className="flex items-center gap-0.5 text-[#EAB308]">
                {[1, 2, 3, 4, 5].map((n) => (
                  <StarIcon
                    key={n}
                    size={13}
                    filled={n <= Math.round(effectiveRating || 5)}
                  />
                ))}
              </span>
              <strong className="font-bold text-[#192B46]">★ Reseñas</strong>
              <span className="rounded-full bg-[#FFF8F0] px-2 py-0.5 font-mono text-[11px] font-bold text-[#B94417]">
                {effectiveVerifiedCount > 0
                  ? `${effectiveRating.toFixed(1)} (${effectiveVerifiedCount})`
                  : "Ver opiniones"}
              </span>
            </button>

            <span
              data-testid="pdp-stock-badge"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
                !isAvailable
                  ? "bg-red-100 text-red-800"
                  : availableQty <= 15
                    ? "bg-amber-100 text-amber-900"
                    : "bg-emerald-50 text-emerald-900"
              }`}
            >
              <span
                className={`size-2 rounded-full ${
                  !isAvailable
                    ? "bg-red-600"
                    : availableQty <= 15
                      ? "bg-amber-600"
                      : "bg-emerald-600"
                }`}
              />
              <span>
                {!isAvailable
                  ? "Agotado temporalmente"
                  : `Existencias: ${availableQty} ${
                      unitsPerPack > 1 ? `cajas/packs (${availableQty * unitsPerPack} uds base)` : "unidades disponibles"
                    }`}
              </span>
            </span>
          </div>

          {/* Formulario de Compra */}
          <form onSubmit={handleAddToCart} className="mt-5 space-y-5 border-t border-line pt-5">
            {/* Bloque de Precio, Unidades por Presentación y Equivalencia */}
            <div className="rounded-2xl border border-[#192B46]/15 bg-white p-4 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#B94417]">
                      {unitsPerPack > 1
                        ? `Presentación por Caja / Pack (${unitsPerPack} unidades)`
                        : "Precio Presentación Individual (IVA incl.)"}
                    </span>
                    {hasSavings && (
                      <span className="rounded-full bg-[#B94417] px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                        -{savingsPercent}% OFF
                      </span>
                    )}
                  </div>

                  {hasSavings && selectedVariant?.compareAtPrice && (
                    <p className="mt-1.5 text-xs font-medium text-[#273447]">
                      Precio lista:{" "}
                      <span className="font-mono font-semibold line-through tabular-nums">
                        {formatMoney(selectedVariant.compareAtPrice)}
                      </span>
                    </p>
                  )}

                  <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                    <p
                      data-testid="pdp-active-price"
                      className="display-m tabular-nums text-[#192B46] transition-all duration-300"
                    >
                      {formatMoney(
                        selectedVariant?.price ?? product.priceRange.minVariantPrice,
                      )}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[#192B46]/15 bg-[#FFF8F0] px-3 py-2 text-right transition-all duration-300">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#192B46]">
                    Peso: {packageWeightLabel}
                  </span>
                  <span
                    data-testid="pdp-price-per-kilo"
                    className="font-mono text-xs font-extrabold text-[#B94417] sm:text-sm"
                  >
                    ${pricePerKiloCop.toLocaleString("es-CO")} COP / kg
                  </span>
                </div>
              </div>

              <p className="mt-2.5 rounded-lg bg-[#FFF8F0] px-3 py-1.5 text-xs font-semibold text-[#192B46]">
                {unitsPerPack > 1
                  ? `📦 Esta presentación (${packageWeightLabel}) contiene ${unitsPerPack} unidades individuales y descuenta ${totalPhysicalUnitsSelected} unidades del inventario físico.`
                  : `🐾 Presentación individual de ${packageWeightLabel} ($${pricePerKiloCop.toLocaleString("es-CO")} COP/kg). También disponible en pack y caja mayorista.`}
              </p>
            </div>

            {/* Selector de Variantes (Unidad vs. Pack vs. Caja Mayorista) */}
            {product.variants.length > 1 && (
              <fieldset className="space-y-2.5">
                <legend className="text-xs font-bold uppercase tracking-wider text-[#192B46]">
                  Elige variante o presentación ({product.variants.length} opciones):
                </legend>
                <div className="grid grid-cols-1 gap-2.5 pt-1">
                  {product.variants.map((variant) => {
                    const active = variant.id === selectedVariant?.id;
                    const varQty =
                      variant.availableQuantity ?? product.totalAvailableStock ?? 0;
                    const varAvail = variant.availableForSale && varQty > 0;
                    const varPack = variant.unitsPerPack ?? 1;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={!varAvail}
                        onClick={() => setSelectedVariantId(variant.id)}
                        aria-pressed={active}
                        className={cn(
                          "flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all",
                          active
                            ? "border-[#192B46] bg-[#192B46] text-white ring-2 ring-[#192B46]/20 shadow-xs"
                            : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]",
                          !varAvail && "cursor-not-allowed opacity-45 line-through",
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
                            <span className="block text-xs font-bold leading-snug sm:text-sm">
                              {variant.title}
                            </span>
                            <span
                              className={`mt-0.5 block font-mono text-[11px] ${
                                active ? "text-[#E2A856]" : "text-[#273447]"
                              }`}
                            >
                              SKU: {variant.sku} ·{" "}
                              {varPack > 1 ? `Contiene ${varPack} uds` : "1 unidad"} · {varQty} disp.
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <span className="block font-mono text-xs font-extrabold tabular-nums sm:text-sm">
                            {formatMoney(variant.price)}
                          </span>
                          {variant.compareAtPrice &&
                            Number(variant.compareAtPrice.amount) >
                              Number(variant.price.amount) && (
                              <span
                                className={cn(
                                  "block font-mono text-[10px] line-through tabular-nums",
                                  active ? "text-white/70" : "text-[#273447]",
                                )}
                              >
                                {formatMoney(variant.compareAtPrice)}
                              </span>
                            )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {/* Cantidad + Botones de Compra + Cotizar por Volumen */}
            <div className="space-y-2.5">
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
                  type="submit"
                  disabled={!isAvailable || adding || buyingNow}
                  className="btn btn-primary h-12 flex-1 justify-center text-sm"
                >
                  {!isAvailable ? (
                    "Agotado"
                  ) : added ? (
                    <>
                      <CheckIcon size={16} />
                      <span>¡Agregado al carrito!</span>
                    </>
                  ) : adding ? (
                    "Agregando…"
                  ) : (
                    `+ Agregar al carrito · ${formatMoney(totalLineMoney)}`
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleBuyNow}
                  disabled={!isAvailable || adding || buyingNow}
                  className="btn btn-secondary h-11 w-full justify-center text-xs font-bold"
                >
                  {buyingNow
                    ? "Redirigiendo al pago…"
                    : `Ir a pagar (${totalPhysicalUnitsSelected} ${totalPhysicalUnitsSelected === 1 ? "ud" : "uds"}) →`}
                </button>

                <button
                  type="button"
                  onClick={openDistributorForm}
                  className="btn btn-ghost h-11 w-full justify-center text-xs font-bold"
                >
                  Quiero ser distribuidor
                </button>
              </div>
            </div>

            {/* Resumen de Flete, Presentación y Garantía Documentada Samba Pet */}
            <div className="space-y-2 rounded-2xl border border-[#192B46]/15 bg-[#FFF8F0] p-4 text-xs text-[#192B46]">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#B94417]">
                <span className="inline-flex items-center gap-1.5">
                  <VerifiedBadgeIcon size={15} />
                  <span>Garantía Oficial de Planta · {site.legalName}</span>
                </span>
                <span className="rounded-full bg-[#192B46] px-2.5 py-0.5 text-[10px] font-bold text-white">
                  NIT {site.nit}
                </span>
              </div>
              <ul className="space-y-1.5 text-[#273447]">
                <li>
                  • <strong>Presentación elegida:</strong> {selectedVariant?.title} (
                  {unitsPerPack > 1
                    ? `contiene ${unitsPerPack} unidades por caja/pack`
                    : "1 unidad individual"}
                  ).
                </li>
                <li>
                  • <strong>Flete y envío a toda Colombia:</strong> Envío gratis ($0 COP) pagando en línea con Wompi o Mercado Pago, o Pago Contra Entrega con Coordinadora.
                </li>
                <li>
                  • <strong>Garantía documentada:</strong> Sellado hermético de doble riel, trazabilidad de lote y reposición o reembolso directo con Samba Pet.
                </li>
              </ul>
            </div>
          </form>

          {/* Recomendación Cruzada de Producto Complementario para Perros */}
          {crossSellProduct && (
            <div className="mt-6 rounded-2xl border border-[#192B46]/15 bg-white p-4 shadow-2xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#B94417]">
                🐾 Complementa el pedido de tu perro
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {crossSellProduct.featuredImage && (
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-[#192B46]/10 bg-[#FFF8F0]">
                      <Image
                        src={crossSellProduct.featuredImage.url}
                        alt={crossSellProduct.title}
                        fill
                        sizes="56px"
                        className="object-cover"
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
                  className="shrink-0 rounded-xl border border-[#192B46]/25 bg-[#FFF8F0] px-3 py-2 text-xs font-bold text-[#192B46] transition-colors hover:bg-[#192B46] hover:text-white"
                >
                  Ver →
                </Link>
              </div>
            </div>
          )}

          {children}
        </div>
      </div>

      {/* Barra Fija Inferior de Compra Rápida en Celular (Siempre visible en móvil) */}
      <div
        data-testid="mobile-sticky-purchase-bar"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#192B46]/15 bg-white/95 px-3.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-8px_24px_rgba(25,43,70,0.12)] backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="line-clamp-1 text-[11px] font-bold leading-tight text-[#192B46]">
              {selectedVariant?.title ?? product.title}
            </p>
            <p className="font-mono text-xs font-extrabold tabular-nums text-[#B94417] sm:text-sm">
              {formatMoney(totalLineMoney)} · {packageWeightLabel}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => openReviewsPanel(product.handle, product.title)}
              className="rounded-full border border-[#192B46]/20 bg-[#FFF8F0] px-2.5 py-2 text-[11px] font-bold text-[#192B46]"
            >
              ★ Reseñas
            </button>
            <button
              type="button"
              onClick={() => void handleAddToCart()}
              disabled={!isAvailable || adding || buyingNow}
              className="btn btn-primary h-10 px-3.5 text-xs"
            >
              {added ? "¡Agregado!" : adding ? "..." : "Comprar"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
