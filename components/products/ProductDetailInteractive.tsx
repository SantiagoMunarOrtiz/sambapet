"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { trackStorefrontTelemetryAction } from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { ProductImageGallery } from "@/components/products/ProductImageGallery";
import {
  CheckIcon,
  MinusIcon,
  PlusIcon,
  StarIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import type { Product, ProductVariant } from "@/lib/shopify/types";
import { cn, formatMoney } from "@/lib/utils";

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
 * Phase 5 — Complete Product Detail Experience:
 * - Synchronizes variant selection across the image gallery, price, compare-at price,
 *   savings badge, SKU, real-time stock count, and cart/checkout actions.
 * - Includes a horizontal Product Switcher Slide Rail for Mobile, Tablet, and Desktop.
 * - Uses a balanced 2-column grid on Tablet (md) and Desktop (lg) and a clean single-column
 *   stack with a sticky mobile purchase bar on Mobile (<768px).
 */
export function ProductDetailInteractive({
  product: initialProduct,
  lineProducts = [],
  businessLineLabel,
  isEcological,
  cardBg: initialCardBg,
  ratingSummary: initialRatingSummary,
  crossSellProduct,
  children,
}: ProductDetailInteractiveProps) {
  const router = useRouter();
  const { addItem } = useCart();
  const switcherRailRef = useRef<HTMLDivElement>(null);

  const [optimisticSwitch, setOptimisticSwitch] = useState<{
    fromHandle: string;
    target: Product;
  } | null>(null);
  const product =
    optimisticSwitch && optimisticSwitch.fromHandle === initialProduct.handle
      ? optimisticSwitch.target
      : initialProduct;
  const cardBg =
    product.cardConfig?.backgroundColor ||
    initialCardBg ||
    (isEcological ? "#ECFDF5" : "#F4F8FB");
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
      let sid = window.sessionStorage.getItem("videcol_pseudo_session");
      if (!sid) {
        sid = `s-${Math.random().toString(36).slice(2, 11)}-${Date.now()}`;
        window.sessionStorage.setItem("videcol_pseudo_session", sid);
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
      {/* Riel Deslizable de Selección Rápida de Producto (Mobile, Tablet y Desktop) */}
      {lineProducts.length > 1 && (
        <div
          data-testid="product-switcher-slide"
          className="mt-4 rounded-2xl border border-[#047857]/20 bg-white p-3 shadow-2xs sm:mt-5 sm:p-3.5"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex size-5 items-center justify-center rounded-full bg-[#ECFDF5] text-xs">
                {isEcological ? "🌱" : "💧"}
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#047857]">
                Escoge tu producto en {businessLineLabel} ({lineProducts.length}):
              </span>
            </div>
            <div className="hidden items-center gap-1.5 sm:flex">
              <button
                type="button"
                onClick={() => scrollSwitcherRail(-1)}
                aria-label="Deslizar productos a la izquierda"
                className="grid size-7 place-items-center rounded-full border border-emerald-950/15 bg-bone text-xs font-bold text-ink transition-colors hover:border-[#047857] hover:bg-[#047857] hover:text-white"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => scrollSwitcherRail(1)}
                aria-label="Deslizar productos a la derecha"
                className="grid size-7 place-items-center rounded-full border border-emerald-950/15 bg-bone text-xs font-bold text-ink transition-colors hover:border-[#047857] hover:bg-[#047857] hover:text-white"
              >
                ›
              </button>
            </div>
          </div>

          <div
            ref={switcherRailRef}
            className="no-scrollbar flex snap-x snap-mandatory items-stretch gap-2.5 overflow-x-auto pb-1"
            role="navigation"
            aria-label={`Cambiar entre productos de ${businessLineLabel}`}
          >
            {lineProducts.map((item) => {
              const isCurrentProduct = item.handle === product.handle;
              const thumbUrl =
                item.featuredImage?.url ??
                item.images[0]?.url ??
                "/images/products/quavite-chrome-1.webp";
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
                      ? "border-[#047857] bg-[#ECFDF5] ring-2 ring-[#047857]/20 shadow-2xs"
                      : "border-emerald-950/12 bg-bone/50 hover:border-[#047857]/45 hover:bg-white",
                  )}
                >
                  <div className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-emerald-950/10 bg-white">
                    <Image
                      src={thumbUrl}
                      alt={item.title}
                      fill
                      sizes="48px"
                      className="object-contain p-1"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "line-clamp-2 text-xs font-bold leading-tight",
                        isCurrentProduct ? "text-[#047857]" : "text-ink",
                      )}
                    >
                      {item.title}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] font-bold tabular-nums text-mute">
                      {formatMoney(item.priceRange.minVariantPrice)}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Layout Principal de 2 Columnas desde Tablet (md >= 768px) y Escritorio (lg >= 1024px) */}
      <div className="mt-5 grid items-start gap-6 sm:mt-6 md:grid-cols-12 md:gap-7 lg:mt-8 lg:gap-12">
        {/* Columna Izquierda: Galería Interactiva Profesional */}
        <div className="w-full min-w-0 md:sticky md:top-24 md:col-span-6 lg:static lg:col-span-7">
          <ProductImageGallery
            images={product.images}
            productTitle={product.title}
            backgroundColor={cardBg}
            externalActiveImageUrl={selectedVariant?.image?.url ?? null}
          />
        </div>

        {/* Columna Derecha: Jerarquía de Compra y Confianza */}
        <div className="w-full min-w-0 md:col-span-6 lg:sticky lg:top-28 lg:col-span-5">
          {/* Insignias Superiores Unificadas en Verde VIDECOL */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${
                isEcological
                  ? "border-[#047857] bg-[#047857] text-white"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857]"
              }`}
            >
              <span aria-hidden>{isEcological ? "🌱" : "💧"}</span>
              <span>{businessLineLabel}</span>
            </span>

            {product.category && (
              <span className="rounded-full border border-emerald-950/15 bg-white px-2.5 py-0.5 text-xs font-semibold text-ink">
                {product.category}
              </span>
            )}

            <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#047857]">
              SKU: {selectedVariant?.sku ?? product.reference ?? "VIDECOL"}
            </span>
          </div>

          <h1 className="display-m mt-3 text-ink">{product.title}</h1>

          {/* Calificación de Compradores Verificados y Estado de Stock en Vivo */}
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <a
              href="#reviews"
              data-testid="pdp-verified-rating-summary"
              className="inline-flex items-center gap-2 rounded-full border border-emerald-950/12 bg-white px-3.5 py-1.5 text-xs transition-colors hover:border-[#047857]"
            >
              {(ratingSummary.verifiedCount ?? 0) > 0 ? (
                <>
                  <span className="flex items-center gap-0.5 text-[#EAB308]">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <StarIcon
                        key={n}
                        size={13}
                        filled={n <= Math.round(ratingSummary.rating)}
                      />
                    ))}
                  </span>
                  <strong className="font-bold text-ink">
                    {ratingSummary.rating.toFixed(1)}
                  </strong>
                  <span className="text-[#047857] font-semibold">
                    ✓ ({ratingSummary.verifiedCount}{" "}
                    {ratingSummary.verifiedCount === 1
                      ? "opinión verificada"
                      : "opiniones verificadas"}
                    ) · <span className="underline">Ver opiniones</span>
                  </span>
                </>
              ) : (
                <span className="font-medium text-mute">
                  Aún no hay reseñas de este producto ·{" "}
                  <span className="font-semibold text-[#047857] underline">
                    Ver opiniones
                  </span>
                </span>
              )}
            </a>

            <span
              data-testid="pdp-stock-badge"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
                !isAvailable
                  ? "bg-red-100 text-red-800"
                  : availableQty <= 15
                    ? "bg-amber-100 text-amber-900"
                    : "bg-[#ECFDF5] text-[#047857]"
              }`}
            >
              <span
                className={`size-2 rounded-full ${
                  !isAvailable
                    ? "bg-red-600"
                    : availableQty <= 15
                      ? "bg-amber-600"
                      : "bg-[#047857]"
                }`}
              />
              <span>
                {!isAvailable
                  ? "Agotado temporalmente"
                  : availableQty <= 15
                    ? `¡Últimas ${availableQty} unidades disponibles!`
                    : `Disponible · ${availableQty} unidades en bodega`}
              </span>
            </span>
          </div>

          {/* Formulario de Compra Sincronizado */}
          <form onSubmit={handleAddToCart} className="mt-5 space-y-5 border-t border-line pt-5">
            {/* Bloque Profesional de Oferta (Antes y Después) y Ahorro */}
            <div className="rounded-2xl border border-[#047857]/25 bg-white p-4 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#047857]">
                      {hasSavings ? "🔥 Precio en Oferta Oficial (IVA incluido)" : "Precio Oficial (IVA incluido)"}
                    </span>
                    {hasSavings && (
                      <span className="rounded-full bg-[#047857] px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                        -{savingsPercent}% OFF
                      </span>
                    )}
                  </div>

                  {hasSavings && selectedVariant?.compareAtPrice && (
                    <p className="mt-1.5 text-xs font-medium text-mute">
                      Precio Antes:{" "}
                      <span className="font-mono font-semibold text-mute line-through tabular-nums">
                        {formatMoney(selectedVariant.compareAtPrice)}
                      </span>
                    </p>
                  )}

                  <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                    <p
                      data-testid="pdp-active-price"
                      className="display-m tabular-nums text-ink"
                    >
                      {formatMoney(
                        selectedVariant?.price ?? product.priceRange.minVariantPrice,
                      )}
                    </p>
                  </div>
                </div>

                {hasSavings && (
                  <div className="rounded-xl border border-[#047857]/25 bg-[#ECFDF5] px-3 py-2 text-right">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#047857]">
                      Tu ahorro directo
                    </span>
                    <span className="font-mono text-xs font-extrabold text-[#047857] sm:text-sm">
                      {formatMoney({ amount: String(savingsCop), currencyCode })} (-
                      {savingsPercent}%)
                    </span>
                  </div>
                )}
              </div>

              {selectedVariant?.unitsPerPack && selectedVariant.unitsPerPack > 1 && (
                <p className="mt-2.5 rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#047857]">
                  📦 Presentación por paca/kit: equivale a {selectedVariant.unitsPerPack}{" "}
                  unidades base de inventario.
                </p>
              )}
            </div>

            {/* Selector de Presentación / Variante (Legible 100% en Mobile, Tablet y Desktop sin cortar texto) */}
            {product.variants.length > 1 && (
              <fieldset className="space-y-2.5">
                <legend className="text-xs font-bold uppercase tracking-wider text-mute">
                  Selecciona tu presentación ({product.variants.length} opciones):
                </legend>
                <div className="grid grid-cols-1 gap-2.5 pt-1">
                  {product.variants.map((variant) => {
                    const active = variant.id === selectedVariant?.id;
                    const varQty =
                      variant.availableQuantity ?? product.totalAvailableStock ?? 0;
                    const varAvail = variant.availableForSale && varQty > 0;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={!varAvail}
                        onClick={() => setSelectedVariantId(variant.id)}
                        aria-pressed={active}
                        className={cn(
                          "flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-[#047857]",
                          active
                            ? "border-[#047857] bg-[#047857] text-white ring-2 ring-[#047857]/20 shadow-xs"
                            : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]",
                          !varAvail && "cursor-not-allowed opacity-45 line-through",
                        )}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <span
                            aria-hidden
                            className={cn(
                              "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border text-[10px] font-bold",
                              active
                                ? "border-white bg-white text-[#047857]"
                                : "border-[#047857] bg-white/80 text-transparent",
                            )}
                          >
                            ●
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="block text-xs font-bold leading-snug sm:text-sm">
                              {variant.title}
                            </span>
                            {variant.sku && (
                              <span
                                className={`mt-0.5 block font-mono text-[11px] ${
                                  active ? "text-emerald-100" : "text-[#047857]/80"
                                }`}
                              >
                                SKU: {variant.sku} · {varQty} disp.
                              </span>
                            )}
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
                                  active ? "text-emerald-200" : "text-mute",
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

            {/* Controles de Cantidad + Botones de Compra */}
            <div className="space-y-2.5">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="inline-flex h-12 items-center justify-between rounded-full border border-emerald-950/15 bg-white px-2 sm:w-36">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="grid size-9 place-items-center rounded-full text-ink hover:bg-emerald-950/5"
                    aria-label="Disminuir cantidad"
                  >
                    <MinusIcon />
                  </button>
                  <span
                    className="w-8 text-center text-sm font-bold tabular-nums text-ink"
                    aria-live="polite"
                  >
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) => Math.min(Math.max(1, availableQty), q + 1))
                    }
                    className="grid size-9 place-items-center rounded-full text-ink hover:bg-emerald-950/5"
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

              <button
                type="button"
                onClick={handleBuyNow}
                disabled={!isAvailable || adding || buyingNow}
                className="btn btn-secondary h-12 w-full justify-center text-sm font-bold"
              >
                {buyingNow
                  ? "Redirigiendo al checkout…"
                  : `Comprar ahora (${quantity} ${quantity === 1 ? "unidad" : "unidades"}) →`}
              </button>

              {added && (
                <div
                  role="status"
                  className="rounded-xl border-2 border-[#047857] bg-[#ECFDF5] p-3 text-xs font-semibold text-emerald-950 shadow-xs"
                >
                  🛡️ <strong className="text-[#047857]">¡Producto agregado con Doble Garantía Activa!</strong> Recuerda que tienes{" "}
                  <strong>1 Mes (30 días) para devolver el producto</strong> si no te convence o no se adapta a tu grifo, más{" "}
                  <strong>1 Año de Garantía Oficial de Fabricante</strong>.
                </div>
              )}
            </div>

            {/* Tarjeta de Beneficios Verificados, Garantía de 1 Año, Devolución de 1 Mes y Envío */}
            <div className="space-y-2.5 rounded-2xl border border-[#047857]/25 bg-[#ECFDF5] p-4 text-xs text-ink">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#047857]">
                <span className="inline-flex items-center gap-2">
                  <VerifiedBadgeIcon size={15} />
                  <span>Garantía Oficial 1 Año + 1 Mes de Devolución Sin Riesgo</span>
                </span>
                <span className="rounded-full bg-[#047857] px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                  ★ +5 Años de Trayectoria
                </span>
              </div>
              <ul className="space-y-1.5 text-ink/85">
                <li>
                  • <strong>🏢 +5 Años de Trayectoria en Colombia:</strong> Respaldo directo de{" "}
                  <strong>VIDECOL PRODUCTOS ECOLÓGICOS SAS (NIT 901.674.642)</strong> con bodegas y soporte técnico propio.
                </li>
                <li>
                  • <strong>🛡️ 1 Mes (30 Días) para Devolver el Producto:</strong> Pruébalo en casa con total tranquilidad; si no le sirve a tu grifo o no estás 100 % satisfecho, puedes devolverlo durante el primer mes.
                </li>
                <li>
                  • <strong>🏆 1 Año (12 Meses) de Garantía Oficial de Fabricante:</strong> Cobertura directa sobre defectos de fabricación, cuerpo cromado, válvula desviadora y sellos hidrostáticos.
                </li>
                <li>
                  • <strong>Envío Gratis ($0 COP)</strong> a toda Colombia pagando 100% en línea
                  con Wompi Bancolombia (PSE, Nequi, Tarjetas) o Mercado Pago.
                </li>
              </ul>
            </div>

            {/* Bloque Estratégico de Reseñas y Fotos Reales Arriba en la Ficha (Genera Seguridad Inmediata sin Bajar toda la Página) */}
            {(ratingSummary.verifiedCount ?? 0) > 0 && (
              <div className="rounded-2xl border-2 border-amber-400/50 bg-gradient-to-br from-amber-50/80 via-white to-[#ECFDF5]/60 p-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="flex items-center gap-0.5 text-[#EAB308]">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <StarIcon key={`top-star-${n}`} size={13} filled />
                      ))}
                    </span>
                    <span className="font-mono text-xs font-black text-ink">
                      {ratingSummary.rating.toFixed(1)} / 5
                    </span>
                    <span className="rounded-full bg-[#047857] px-2 py-0.5 text-[10px] font-extrabold text-white">
                      ✓ {ratingSummary.verifiedCount} Compras Verificadas
                    </span>
                  </div>
                  <a
                    href="#reviews"
                    className="text-xs font-extrabold text-[#047857] underline hover:text-ink"
                  >
                    Ver todas las opiniones ↓
                  </a>
                </div>

                {!isEcological && (
                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex -space-x-2 overflow-hidden">
                      {[
                        "/images/resenas/foto1-resena.jpeg",
                        "/images/resenas/foto-resena4.jpeg",
                        "/images/resenas/foto-resena3.jpeg",
                        "/images/resenas/foto-resena5.jpeg",
                      ].map((imgSrc) => (
                        <a
                          key={imgSrc}
                          href="#reviews"
                          className="relative inline-block size-11 shrink-0 overflow-hidden rounded-xl border-2 border-white bg-bone shadow-2xs"
                        >
                          <Image
                            src={imgSrc}
                            alt="Foto real de cliente en Colombia"
                            fill
                            sizes="44px"
                            className="object-cover"
                          />
                        </a>
                      ))}
                    </div>
                    <p className="text-[11px] leading-snug text-ink/85">
                      <strong>&ldquo;Me gustó el filtro la verdad: el agua antes salía medio amarilla y ahora sale clarita y elimina las bacterias.&rdquo;</strong>{" "}
                      <span className="text-[#047857] font-semibold">
                        — Camila R., Medellín (✓ Compra verificada)
                      </span>
                    </p>
                  </div>
                )}
              </div>
            )}
          </form>

          {/* Integración Oficial con Publicación Externa en Mercado Libre (Sección 2) */}
          {product.mercadoLibreEnabled !== false && product.mercadoLibreUrl && (
            <div
              data-testid="mercadolibre-integration-card"
              className="mt-5 rounded-2xl border border-amber-400/60 bg-amber-50/70 p-4 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFE600] px-2.5 py-0.5 text-[11px] font-extrabold text-slate-900 shadow-2xs">
                    <span>🤝</span>
                    <span>Marketplace Externo · Mercado Libre Colombia</span>
                  </span>
                  <h2 className="mt-2 text-sm font-bold text-ink">
                    También puedes consultar este producto en Mercado Libre
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-ink/80">
                    Compra directamente aquí en la tienda oficial <strong>VIDECOL</strong> con
                    Wompi Bancolombia (Envío Gratis) o Contra Entrega, o consulta la publicación
                    de referencia en el marketplace externo de Mercado Libre.
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <a
                  href={product.mercadoLibreUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => emitTelemetry("MERCADOLIBRE_CLICK")}
                  data-testid="mercadolibre-external-link"
                  className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-900/15 bg-[#FFE600] px-4 py-2.5 text-xs font-extrabold text-slate-900 shadow-2xs transition-all hover:bg-[#f5dc00] focus-visible:outline-2 focus-visible:outline-slate-900 sm:w-auto"
                >
                  <span>Ver publicación en Mercado Libre</span>
                  <span aria-hidden className="text-sm leading-none">
                    ↗
                  </span>
                </a>
                <span className="text-[11px] text-mute">
                  Se abre en una nueva pestaña externa (mercadolibre.com.co)
                </span>
              </div>
            </div>
          )}

          {/* Sección Independiente de Autenticidad Técnica y Trazabilidad del Producto (Sección 6) */}
          {product.authenticityInfo && (
            <div
              data-testid="product-authenticity-section"
              className="mt-5 rounded-2xl border border-emerald-950/12 bg-white p-4 text-xs shadow-2xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#047857]">
                  <VerifiedBadgeIcon size={14} />
                  <span>Autenticidad Técnica y Origen del Producto</span>
                </span>
                {product.authenticityInfo.hasVerifiedSupplier && (
                  <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#047857]">
                    Ref: {product.authenticityInfo.referenceCode}
                  </span>
                )}
              </div>
              <dl className="mt-2.5 grid grid-cols-1 gap-1.5 text-ink/85 sm:grid-cols-2">
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-mute">
                    Fabricante / Tecnología
                  </dt>
                  <dd className="font-semibold text-ink">
                    {product.authenticityInfo.manufacturerName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-mute">
                    Comercializador en Colombia
                  </dt>
                  <dd className="font-semibold text-ink">
                    {product.authenticityInfo.distributorName}
                  </dd>
                </div>
              </dl>
              {product.authenticityInfo.certificationStandard && (
                <p className="mt-2 rounded-lg bg-bone px-2.5 py-1.5 text-[11px] font-medium text-ink">
                  • <strong>Especificación / Norma Documentada:</strong>{" "}
                  {product.authenticityInfo.certificationStandard}
                </p>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-mute">
                Nota de transparencia: Esta sección verifica la ficha técnica y el origen de
                suministro del producto (independiente de la insignia{" "}
                <strong>✓ Compra verificada</strong> de las opiniones de clientes). Los enlaces a
                Mercado Libre son informativos y no implican certificación ni aval por parte de
                dicho marketplace.
              </p>
            </div>
          )}

          {/* Recomendación Cruzada (Cross-Sell) del Cartucho o Producto Complementario */}
          {crossSellProduct && (
            <div className="mt-6 rounded-2xl border border-emerald-950/12 bg-white p-4 shadow-2xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#047857]">
                💡 Recomendado para tu compra
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {crossSellProduct.featuredImage && (
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-emerald-950/10 bg-[#F4F8FB]">
                      <Image
                        src={crossSellProduct.featuredImage.url}
                        alt={crossSellProduct.title}
                        fill
                        sizes="56px"
                        className="object-contain p-1"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/products/${crossSellProduct.handle}`}
                      className="line-clamp-2 text-xs font-bold leading-snug text-ink hover:text-[#047857]"
                    >
                      {crossSellProduct.title}
                    </Link>
                    <span className="mt-0.5 block font-mono text-xs font-bold text-[#047857]">
                      {formatMoney(crossSellProduct.priceRange.minVariantPrice)}
                    </span>
                  </div>
                </div>
                <Link
                  href={`/products/${crossSellProduct.handle}`}
                  className="shrink-0 rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-3 py-2 text-xs font-bold text-[#047857] transition-colors hover:bg-[#047857] hover:text-white"
                >
                  Ver →
                </Link>
              </div>
            </div>
          )}

          {children}
        </div>
      </div>

      {/* Barra Fija Inferior de Compra Rápida en Móvil (Sticky Mobile Purchase Bar) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-emerald-950/15 bg-white/95 px-3.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2.5 shadow-lg backdrop-blur-md sm:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="line-clamp-1 text-[11px] font-bold leading-tight text-ink">
              {selectedVariant?.title ?? product.title}
            </p>
            <p className="font-mono text-sm font-extrabold tabular-nums text-[#047857]">
              {formatMoney(totalLineMoney)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void handleAddToCart()}
              disabled={!isAvailable || adding || buyingNow}
              className="btn btn-primary h-10 px-3.5 text-xs"
            >
              {added ? "¡Agregado!" : adding ? "..." : "+ Carrito"}
            </button>
            <button
              type="button"
              onClick={handleBuyNow}
              disabled={!isAvailable || adding || buyingNow}
              className="btn btn-secondary h-10 px-3 text-xs"
            >
              Comprar
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
