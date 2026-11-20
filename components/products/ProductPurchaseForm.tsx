"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { CheckIcon, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import type { Product, ProductVariant } from "@/lib/shopify/types";
import { cn, formatMoney } from "@/lib/utils";

export function ProductPurchaseForm({ product }: { product: Product }) {
  const router = useRouter();
  const { addItem } = useCart();
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product.variants.find((v) => v.availableForSale)?.id ?? product.variants[0]?.id ?? "",
  );
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [added, setAdded] = useState(false);

  const selectedVariant: ProductVariant | undefined =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariant || !selectedVariant.availableForSale || adding || buyingNow) return;
    setAdding(true);
    const ok = await addItem(selectedVariant.id, quantity);
    setAdding(false);
    if (ok) {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    }
  };

  const handleBuyNow = async () => {
    if (!selectedVariant || !selectedVariant.availableForSale || adding || buyingNow) return;
    setBuyingNow(true);
    const ok = await addItem(selectedVariant.id, quantity);
    setBuyingNow(false);
    if (ok) {
      router.push("/checkout");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex items-baseline gap-3">
        <p className="display-m tabular-nums text-ink">
          {formatMoney(selectedVariant?.price ?? product.priceRange.minVariantPrice)}
        </p>
        {selectedVariant?.compareAtPrice && (
          <p className="text-base text-mute line-through tabular-nums">
            {formatMoney(selectedVariant.compareAtPrice)}
          </p>
        )}
      </div>

      {product.variants.length > 1 && (
        <fieldset className="space-y-2.5">
          <legend className="eyebrow text-mute">
            {product.options[0]?.name ?? "Presentación"}
          </legend>
          <div className="flex flex-wrap gap-2.5 pt-1">
            {product.variants.map((variant) => {
              const active = variant.id === selectedVariant?.id;
              return (
                <button
                  key={variant.id}
                  type="button"
                  disabled={!variant.availableForSale}
                  onClick={() => setSelectedVariantId(variant.id)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-xl border px-4 py-2 text-sm font-semibold transition-colors",
                    active
                      ? "border-[#047857] bg-[#047857] text-white"
                      : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]",
                    !variant.availableForSale && "cursor-not-allowed opacity-40 line-through",
                  )}
                >
                  {variant.title} · {formatMoney(variant.price)}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="inline-flex h-12 items-center justify-between rounded-full border border-line bg-bone px-2 sm:w-36">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="grid size-9 place-items-center rounded-full hover:bg-ink/5"
            aria-label="Disminuir cantidad"
          >
            <MinusIcon />
          </button>
          <span className="w-8 text-center text-sm font-medium tabular-nums" aria-live="polite">
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(99, q + 1))}
            className="grid size-9 place-items-center rounded-full hover:bg-ink/5"
            aria-label="Aumentar cantidad"
          >
            <PlusIcon />
          </button>
        </div>

        <button
          type="submit"
          disabled={!selectedVariant?.availableForSale || adding || buyingNow}
          className="btn btn-primary flex-1"
        >
          {!selectedVariant?.availableForSale ? (
            "Agotado"
          ) : added ? (
            <>
              <CheckIcon size={16} />
              <span>Agregado al carrito</span>
            </>
          ) : adding ? (
            "Agregando…"
          ) : (
            `Agregar al carrito · ${formatMoney({
              amount: String(Number(selectedVariant.price.amount) * quantity),
              currencyCode: selectedVariant.price.currencyCode,
            })}`
          )}
        </button>

        <button
          type="button"
          onClick={handleBuyNow}
          disabled={!selectedVariant?.availableForSale || adding || buyingNow}
          className="btn btn-secondary sm:w-44"
        >
          {buyingNow ? "Procesando…" : "Comprar ahora"}
        </button>
      </div>

      {/* Sello de Confianza y Política Clara de Envío */}
      <div className="rounded-2xl border border-[#047857]/30 bg-[#ECFDF5] p-4 text-xs">
        <div className="flex items-center gap-2 font-bold text-[#047857]">
          <span>🚚 Política Oficial de Envío VIDECOL</span>
        </div>
        <p className="mt-1 leading-relaxed text-ink/85">
          Envío gratis pagando en línea. Contraentrega con costo de envío informado antes de confirmar.
        </p>
      </div>
    </form>
  );
}
