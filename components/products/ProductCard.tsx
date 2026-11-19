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
    <article className="group relative flex flex-col">
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-line bg-bone-2">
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
                sizes="(min-width: 1024px) 30vw, (min-width: 640px) 46vw, 92vw"
                className="object-cover transition-transform duration-500 ease-[var(--ease-out-quart)] group-hover:scale-[1.03]"
              />
              {secondaryImage && (
                <Image
                  src={secondaryImage.url}
                  alt={secondaryImage.altText ?? `${product.title} vista alternativa`}
                  fill
                  sizes="(min-width: 1024px) 30vw, (min-width: 640px) 46vw, 92vw"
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

        <div className="pointer-events-none absolute inset-x-3.5 top-3.5 flex items-center justify-between gap-2 sm:inset-x-4 sm:top-4">
          {product.productType && (
            <span className="rounded-full border border-ink/10 bg-bone/90 px-3 py-1 text-[11px] font-medium tracking-wide text-ink backdrop-blur-md">
              {product.productType}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-ink/85 px-2.5 py-1 text-[11px] font-semibold text-bone backdrop-blur-md">
            <StarIcon size={12} className="text-[#EAB308]" />
            <span>{ratingSummary.rating.toFixed(1)}</span>
            <span className="text-bone/70">({ratingSummary.count})</span>
          </span>
        </div>

        {defaultVariant && defaultVariant.availableForSale && (
          <div className="absolute inset-x-3.5 bottom-3.5 flex justify-end sm:inset-x-4 sm:bottom-4">
            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={adding}
              aria-label={`Agregar ${product.title} (${defaultVariant.title}) al carrito`}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-ink/90 px-4 text-xs font-medium text-bone shadow-lg backdrop-blur-md transition-[transform,opacity,background-color] duration-250 ease-[var(--ease-out-quart)] hover:bg-sage-deep focus-visible:translate-y-0 focus-visible:opacity-100 sm:translate-y-1.5 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100"
            >
              {added ? (
                <>
                  <CheckIcon size={14} />
                  <span>Agregado</span>
                </>
              ) : (
                <>
                  <PlusIcon size={13} />
                  <span>
                    {adding
                      ? "Agregando…"
                      : hasMultipleVariants
                        ? `Agregar · ${defaultVariant.title}`
                        : "Agregar al Carrito"}
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-1 flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1 text-[#EAB308]">
            {[1, 2, 3, 4, 5].map((n) => (
              <StarIcon key={n} size={13} filled />
            ))}
            <span className="ml-1 font-semibold text-ink">{ratingSummary.rating.toFixed(1)}</span>
            <span className="text-mute">· {ratingSummary.count} reseñas</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#15803d]">
            <VerifiedBadgeIcon size={13} />
            <span>Pago Contra Entrega</span>
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <h3 className="display-s text-ink">
            <Link href={`/products/${product.handle}`} className="hover:underline">
              {product.title}
            </Link>
          </h3>
          <p className="shrink-0 text-sm font-medium tabular-nums text-ink">
            {hasMultipleVariants ? "Desde " : ""}
            {formatMoney(product.priceRange.minVariantPrice)}
          </p>
        </div>

        <p className="line-clamp-2 text-sm text-mute">{product.description}</p>

        <div className="mt-2 flex items-center justify-between border-t border-line pt-3 text-xs">
          <span className="truncate pr-2 text-mute">
            {product.variants.map((v) => v.title).join(" · ")}
          </span>
          <Link
            href={`/products/${product.handle}`}
            className="arrow-link inline-flex shrink-0 items-center gap-1.5 font-medium text-ink transition-colors hover:text-sage-deep"
          >
            <span>Ver Detalles</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </article>
  );
}
