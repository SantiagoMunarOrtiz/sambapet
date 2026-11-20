"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import {
  ArrowRight,
  CheckIcon,
  PlusIcon,
  StarIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import { getProductRatingSummary } from "@/lib/reviews/data";
import type { Product } from "@/lib/shopify/types";
import { formatMoney } from "@/lib/utils";

/**
 * Tarjeta de Producto:
 * - En móvil: botón de compra rápida siempre visible y fácil de tocar
 * - En escritorio: zoom sutil 1 -> 1.03 y aparición suave del botón
 * - Incluye prueba social verificada (estrellas + contador de reseñas + insignia de marketing)
 */
export function ProductCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  const { addItem } = useCart();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  const primaryImage = product.featuredImage ?? product.images[0] ?? null;
  const secondaryImage = product.images[1] ?? null;
  const defaultVariant = product.variants.find((v) => v.availableForSale) ?? product.variants[0];
  const hasMultipleVariants = product.variants.length > 1;
  const ratingSummary = getProductRatingSummary(product.handle);

  const handleQuickAdd = async () => {
    if (!defaultVariant || !defaultVariant.availableForSale || adding) return;
    setAdding(true);
    const ok = await addItem(defaultVariant.id, 1);
    setAdding(false);
    if (ok) {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1600);
    }
  };

  return (
    <article className="group relative flex h-auto w-full max-w-full flex-col rounded-2xl border border-line bg-bone p-4 shadow-xs transition-shadow hover:shadow-md sm:p-5">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-line bg-bone-2 sm:aspect-[4/5]">
        <Link
          href={`/products/${product.handle}`}
          aria-label={`Ver ${product.title}`}
          className="relative block h-full w-full"
        >
          {primaryImage ? (
            <>
              <Image
                src={primaryImage.url}
                alt={primaryImage.altText ?? product.title}
                fill
                priority={priority}
                loading={priority ? undefined : "lazy"}
                decoding="async"
                sizes="(min-width: 1024px) 30vw, (min-width: 768px) 46vw, 94vw"
                className="object-cover transition-transform duration-500 ease-[var(--ease-out-quart)] group-hover:scale-[1.03]"
              />
              {secondaryImage && (
                <Image
                  src={secondaryImage.url}
                  alt={secondaryImage.altText ?? `${product.title} vista alternativa`}
                  fill
                  loading="lazy"
                  decoding="async"
                  sizes="(min-width: 1024px) 30vw, (min-width: 768px) 46vw, 94vw"
                  className="object-cover opacity-0 transition-[opacity,transform] duration-500 ease-[var(--ease-out-quart)] group-hover:scale-[1.03] group-hover:opacity-100"
                />
              )}
            </>
          ) : (
            <div className="grid h-full w-full place-items-center p-6 text-center text-xs text-mute">
              <span>{product.title}</span>
            </div>
          )}
        </Link>

        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          {product.productType && (
            <span className="rounded-full border border-ink/10 bg-bone/95 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-ink backdrop-blur-md">
              {product.productType}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-ink/85 px-2.5 py-1 text-[11px] font-semibold text-bone backdrop-blur-md">
            <StarIcon size={12} className="text-[#EAB308]" />
            <span>{ratingSummary.rating.toFixed(1)}</span>
            <span className="text-bone/70">({ratingSummary.count})</span>
          </span>
        </div>
      </div>

      <div className="mt-4 flex h-auto flex-1 flex-col justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1 text-[#EAB308]">
            {[1, 2, 3, 4, 5].map((n) => (
              <StarIcon key={n} size={13} filled />
            ))}
            <span className="ml-1 font-semibold text-ink">{ratingSummary.rating.toFixed(1)}</span>
            <span className="text-mute">({ratingSummary.count})</span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#15803d]">
            <VerifiedBadgeIcon size={12} />
            <span>Contra Entrega</span>
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <h3 className="display-s line-clamp-2 text-ink">
            <Link href={`/products/${product.handle}`} className="hover:underline">
              {product.title}
            </Link>
          </h3>
          <p className="shrink-0 font-[family-name:var(--font-display)] text-base font-bold tabular-nums text-ink">
            {formatMoney(product.priceRange.minVariantPrice)}
          </p>
        </div>

        <p className="line-clamp-2 text-xs leading-relaxed text-mute sm:text-sm">
          {product.description}
        </p>

        {/* Viñetas breves de conversión */}
        <ul className="space-y-1 border-t border-line pt-2.5 text-xs text-ink/85">
          <li className="flex items-center gap-1.5">
            <CheckIcon size={13} className="shrink-0 text-sage-deep" />
            <span className="truncate">Elimina 99.9% de cloro, plomo y sabor</span>
          </li>
          <li className="flex items-center gap-1.5">
            <CheckIcon size={13} className="shrink-0 text-[#15803d]" />
            <span className="truncate">Envío rápido · Pagas al recibir en casa</span>
          </li>
        </ul>

        {/* Botones CTA anchos (w-full) fáciles de pulsar con el pulgar */}
        <div className="mt-1 flex flex-col gap-2 pt-1">
          {defaultVariant && defaultVariant.availableForSale ? (
            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={adding}
              aria-label={`Agregar ${product.title} al carrito`}
              className="btn btn-primary w-full justify-center"
            >
              {added ? (
                <>
                  <CheckIcon size={15} />
                  <span>¡Agregado al Carrito!</span>
                </>
              ) : (
                <>
                  <PlusIcon size={14} />
                  <span>{adding ? "Agregando…" : "Agregar al Carrito"}</span>
                </>
              )}
            </button>
          ) : null}

          <Link
            href={`/products/${product.handle}`}
            className="btn btn-ghost arrow-link min-h-10 w-full justify-center text-xs"
          >
            <span>Ver Beneficios y Especificaciones</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </article>
  );
}
