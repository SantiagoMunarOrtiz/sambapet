"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import {
  CheckIcon,
  PlusIcon,
  StarIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import { getProductRatingSummary } from "@/lib/reviews/data";
import type { Product } from "@/lib/shopify/types";
import { formatMoney } from "@/lib/utils";

/**
 * Reusable VIDECOL / Quavite Product Card:
 * - Square image container (aspect-square) with object-fit: contain (zero cropping or distortion)
 * - Configurable background color, optional image scale, and X/Y position adjustments
 * - Displays business line ("Filtros de agua" | "Productos ecológicos"), category, product name,
 *   presentation selector (individual & packs), price in COP, real-time stock availability,
 *   verified compostability claims (only when supported), and "Agregar al carrito" CTA.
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
  const [adding, setAdding] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [added, setAdded] = useState(false);

  const activeVariant =
    product.variants[selectedVariantIdx] ??
    product.variants.find((v) => v.availableForSale) ??
    product.variants[0];

  const primaryImage =
    activeVariant?.image ?? product.featuredImage ?? product.images[0] ?? null;
  const secondaryImage = product.images[1] ?? null;
  const hasMultipleVariants = product.variants.length > 1;
  const ratingSummary = getProductRatingSummary(product.handle, product.reviewSummary);

  const isEcological = product.businessLine === "ECOLOGICAL_PRODUCTS";
  const businessLineLabel = isEcological ? "Productos ecológicos" : "Filtros de agua";

  const cardBg =
    product.cardConfig?.backgroundColor || (isEcological ? "#ECFDF5" : "#F4F8FB");
  const imgScale = product.cardConfig?.imageScale ?? 1;
  const imgPosX = product.cardConfig?.imagePositionX ?? 50;
  const imgPosY = product.cardConfig?.imagePositionY ?? 50;

  const availableQty =
    activeVariant?.availableQuantity ?? product.totalAvailableStock ?? 0;
  const isAvailable =
    Boolean(activeVariant?.availableForSale) && (availableQty > 0 || product.availableForSale);

  const showCompostableClaim = Boolean(
    product.sustainability?.isCompostable &&
      product.sustainability?.certificationStandard?.trim(),
  );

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
    <article className="group relative flex h-auto w-full max-w-full flex-col rounded-2xl border border-emerald-900/12 bg-white p-4 shadow-xs transition-all duration-300 hover:border-emerald-700/35 hover:shadow-md sm:p-5">
      {/* Contenedor Cuadrado Consistente con object-fit: contain y fondo configurable */}
      <div
        style={{ backgroundColor: cardBg }}
        className="relative aspect-square w-full overflow-hidden rounded-xl border border-emerald-900/10"
      >
        <Link
          href={`/products/${product.handle}`}
          aria-label={`Ver ${product.title}`}
          className="relative block h-full w-full p-4 sm:p-6"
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
                sizes="(min-width: 1024px) 28vw, (min-width: 768px) 44vw, 92vw"
                style={{ objectPosition: `${imgPosX}% ${imgPosY}%` }}
                className="object-contain p-3"
              />
              {secondaryImage && secondaryImage.url !== primaryImage.url && (
                <Image
                  src={secondaryImage.url}
                  alt={secondaryImage.altText ?? `${product.title} vista alternativa`}
                  fill
                  loading="lazy"
                  decoding="async"
                  sizes="(min-width: 1024px) 28vw, (min-width: 768px) 44vw, 92vw"
                  style={{ objectPosition: `${imgPosX}% ${imgPosY}%` }}
                  className="object-contain p-3 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                />
              )}
            </div>
          ) : (
            <div className="grid h-full w-full place-items-center p-6 text-center text-xs text-mute">
              <span>{product.title}</span>
            </div>
          )}
        </Link>

        {/* Insignias superiores: Línea de Negocio + Calificación */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold tracking-wide shadow-2xs backdrop-blur-md ${
              isEcological
                ? "border-[#047857] bg-[#047857] text-white"
                : "border-[#047857]/30 bg-[#ECFDF5]/95 text-[#047857]"
            }`}
          >
            <span>{isEcological ? "🌱" : "💧"}</span>
            <span>{businessLineLabel}</span>
          </span>

          {ratingSummary.count > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#047857]/25 bg-white/95 px-2.5 py-1 text-[11px] font-bold text-ink shadow-2xs backdrop-blur-md">
              <StarIcon size={12} className="text-[#EAB308]" />
              <span>
                {ratingSummary.rating.toFixed(1)} ({ratingSummary.count})
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#047857]/25 bg-[#ECFDF5]/95 px-2.5 py-1 text-[10px] font-semibold text-[#047857] shadow-2xs backdrop-blur-md">
              <span>Envío gratis online</span>
            </span>
          )}
        </div>

        {/* Estado de Stock en Esquina Inferior */}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-2xs backdrop-blur-md ${
              !isAvailable
                ? "bg-red-600/90 text-white"
                : availableQty <= 15
                  ? "bg-amber-500/95 text-ink"
                  : "bg-white/95 text-emerald-800"
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${
                !isAvailable
                  ? "bg-white"
                  : availableQty <= 15
                    ? "bg-ink"
                    : "bg-emerald-600"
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

          {product.category && (
            <span className="truncate rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-medium text-mute backdrop-blur-md">
              {product.category}
            </span>
          )}
        </div>
      </div>

      {/* Cuerpo de la Tarjeta */}
      <div className="mt-4 flex h-auto flex-1 flex-col justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-[11px] font-semibold text-emerald-800">
              {activeVariant?.sku ?? product.reference ?? "VIDECOL"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
              <VerifiedBadgeIcon size={12} />
              <span>Pago Contra Entrega</span>
            </span>
          </div>

          <h3 className="display-s mt-1.5 line-clamp-2 text-ink">
            <Link href={`/products/${product.handle}`} className="hover:underline">
              {product.title}
            </Link>
          </h3>

          {/* Certificación de Compostabilidad (Solo cuando el producto tiene soporte verificado) */}
          {showCompostableClaim && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900">
              <span>♻️</span>
              <span className="truncate">{product.sustainability?.certificationStandard}</span>
            </div>
          )}

          {/* Presentación / Selector de Pack */}
          <div className="mt-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-mute">
              Presentación:
            </p>
            {hasMultipleVariants ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {product.variants.map((v, idx) => {
                  const selected = idx === selectedVariantIdx;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantIdx(idx)}
                      className={`rounded-lg border px-2.5 py-1 text-left text-xs font-medium transition-colors ${
                        selected
                          ? "border-[#047857] bg-[#047857] text-white"
                          : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
                      }`}
                    >
                      {v.title}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-0.5 text-xs font-medium text-ink">
                {activeVariant?.title ?? "Presentación Estándar"}
              </p>
            )}
          </div>
        </div>

        {/* Precio en COP y Conversión de Pack */}
        <div className="border-t border-line pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <span className="text-[11px] text-mute">Precio COP</span>
              {activeVariant?.unitsPerPack && activeVariant.unitsPerPack > 1 && (
                <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                  Equivale a {activeVariant.unitsPerPack} paquetes base
                </span>
              )}
            </div>
            <div className="text-right">
              {activeVariant?.compareAtPrice && (
                <span className="mr-2 text-xs text-mute line-through">
                  {formatMoney(activeVariant.compareAtPrice)}
                </span>
              )}
              <span className="font-[family-name:var(--font-display)] text-lg font-bold tabular-nums text-ink">
                {formatMoney(activeVariant?.price ?? product.priceRange.minVariantPrice)}
              </span>
            </div>
          </div>

          <p className="mt-1.5 text-[11px] leading-snug text-mute">
            Envío gratis pagando en línea. Contraentrega con costo de envío informado antes de confirmar.
          </p>

          {/* Botones Unificados en Verde VIDECOL: Agregar al carrito + Comprar ahora */}
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={!isAvailable || adding || buyingNow}
              aria-label={`Agregar ${product.title} (${activeVariant?.title ?? ""}) al carrito`}
              className="btn btn-primary min-h-11 w-full justify-center px-3 text-xs"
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
              className="btn btn-secondary min-h-11 w-full justify-center px-3 text-xs"
            >
              <span>{buyingNow ? "Procesando…" : "Comprar ahora"}</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
