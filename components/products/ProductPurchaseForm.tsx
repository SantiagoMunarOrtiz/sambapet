"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { CheckIcon, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import type { Product } from "@/lib/shopify/types";
import { cn, formatMoney } from "@/lib/utils";
import { site } from "@/lib/utils/site";

export function ProductPurchaseForm({ product }: { product: Product }) {
  const router = useRouter();
  const { addItem } = useCart();
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product.variants.find((v) => v.availableForSale)?.id ??
      product.variants[0]?.id ??
      "",
  );
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [added, setAdded] = useState(false);

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) ??
    product.variants[0];

  const availableQty =
    selectedVariant?.availableQuantity ?? product.totalAvailableStock ?? 0;
  const isAvailable =
    Boolean(selectedVariant?.availableForSale) &&
    (availableQty > 0 || product.availableForSale);

  const unitPriceCop = Number(
    selectedVariant?.price.amount ?? product.priceRange.minVariantPrice.amount ?? 0,
  );
  const unitsPerPack = selectedVariant?.unitsPerPack ?? 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariant || !isAvailable || adding || buyingNow) return;
    setAdding(true);
    const ok = await addItem(selectedVariant.id, quantity);
    setAdding(false);
    if (ok) {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1600);
    }
  };

  const handleBuyNow = async () => {
    if (!selectedVariant || !isAvailable || adding || buyingNow) return;
    setBuyingNow(true);
    const ok = await addItem(selectedVariant.id, quantity);
    setBuyingNow(false);
    if (ok) {
      router.push("/checkout");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-2">
        <p className="display-m tabular-nums text-[#192B46]">
          ${unitPriceCop.toLocaleString("es-CO")} COP
        </p>
        <p className="text-xs text-[#273447]">
          {unitsPerPack > 1
            ? `Presentación por caja/pack: contiene ${unitsPerPack} unidades individuales.`
            : "Presentación individual · IVA incluido."}
        </p>
      </div>

      {product.variants.length > 1 && (
        <fieldset className="space-y-2">
          <legend className="text-xs font-bold uppercase tracking-wider text-[#192B46]">
            Selecciona presentación:
          </legend>
          <div className="grid grid-cols-1 gap-2">
            {product.variants.map((v) => {
              const active = v.id === selectedVariant?.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantId(v.id)}
                  aria-pressed={active}
                  className={cn(
                    "flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors",
                    active
                      ? "border-[#192B46] bg-[#192B46] text-white"
                      : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]",
                  )}
                >
                  <span>{v.title}</span>
                  <span className="font-mono font-bold">{formatMoney(v.price)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="inline-flex h-12 items-center justify-between rounded-full border border-line bg-white px-2 sm:w-36">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="grid size-9 place-items-center rounded-full text-[#192B46] hover:bg-[#192B46]/5"
            aria-label="Disminuir cantidad"
          >
            <MinusIcon />
          </button>
          <span className="w-8 text-center font-mono text-sm font-bold text-[#192B46]">
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((q) => q + 1)}
            className="grid size-9 place-items-center rounded-full text-[#192B46] hover:bg-[#192B46]/5"
            aria-label="Aumentar cantidad"
          >
            <PlusIcon />
          </button>
        </div>

        <button
          type="submit"
          disabled={!isAvailable || adding || buyingNow}
          className="btn btn-primary h-12 flex-1"
        >
          {added ? (
            <>
              <CheckIcon size={16} />
              <span>¡Agregado al carrito!</span>
            </>
          ) : adding ? (
            "Agregando…"
          ) : (
            "Agregar al carrito"
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={handleBuyNow}
          disabled={!isAvailable || adding || buyingNow}
          className="btn btn-secondary h-11 w-full text-xs"
        >
          {buyingNow ? "Procesando…" : "Ir a pagar ahora"}
        </button>
        <Link href="/distribuidores" className="btn btn-ghost h-11 w-full text-xs">
          Cotizar por volumen
        </Link>
      </div>

      <div className="rounded-2xl border border-line bg-[#FFF8F0] p-4 text-xs text-[#273447]">
        <div className="font-bold text-[#192B46]">
          🚚 Política Oficial de Envío · {site.legalName}
        </div>
        <p className="mt-1">
          Envío gratis ($0 COP) pagando en línea con Wompi o Mercado Pago en toda Colombia.
        </p>
      </div>
    </form>
  );
}
