"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { CheckIcon, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import type { Product, ProductVariant } from "@/lib/shopify/types";
import { cn, formatMoney } from "@/lib/utils";

export const ACTIVE_COUPON_STORAGE_KEY = "videcol_active_coupon_v1";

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
  const [addingCrossSell, setAddingCrossSell] = useState(false);
  const [crossSellAdded, setCrossSellAdded] = useState(false);
  const [couponApplied, setCouponApplied] = useState(false);

  const selectedVariant: ProductVariant | undefined =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];

  const variantId = selectedVariant?.id ?? "";
  const isIndividualFilter =
    variantId === "var-fil-001-ind" ||
    (product.handle === "quavite-chrome-pro" && !variantId.includes("fam"));
  const isFamilyPack =
    variantId === "var-fil-001-fam" ||
    (product.handle === "quavite-chrome-pro" && variantId.includes("fam"));
  const isIndividualCartridge =
    variantId === "var-car-001-uni" ||
    (product.handle === "cartucho-aragon-multietapa" && !variantId.includes("anu"));
  const isPackOfThree =
    variantId === "var-car-001-anu" ||
    (product.handle === "cartucho-aragon-multietapa" && variantId.includes("anu"));
  // El bono VIDECOL5 solo sale predeterminado en el Filtro de Agua (FIL-001-IND)
  const isEligibleForVidecol5 = isIndividualFilter;
  const isEcological = product.businessLine === "ECOLOGICAL_PRODUCTS";

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      try {
        if (isIndividualFilter) {
          window.sessionStorage.setItem(ACTIVE_COUPON_STORAGE_KEY, "VIDECOL5");
          setCouponApplied(true);
        } else {
          setCouponApplied(false);
        }
      } catch {
        // Ignore storage error
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isIndividualFilter]);

  const basePriceCop = Number(
    selectedVariant?.price.amount ?? product.priceRange.minVariantPrice.amount,
  );
  const discountPerUnitCop = isEligibleForVidecol5 ? Math.round(basePriceCop * 0.05) : 0;
  const priceWithCouponCop = basePriceCop - discountPerUnitCop;

  const activateVidecol5InSession = () => {
    try {
      window.sessionStorage.setItem(ACTIVE_COUPON_STORAGE_KEY, "VIDECOL5");
      window.dispatchEvent(new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }));
      setCouponApplied(true);
    } catch {
      // Ignore storage error
    }
  };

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

  const handleApplyCouponAndAdd = async () => {
    if (!selectedVariant || !selectedVariant.availableForSale || adding || buyingNow) return;
    activateVidecol5InSession();
    setAdding(true);
    const ok = await addItem(selectedVariant.id, quantity);
    setAdding(false);
    if (ok) {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    }
  };

  const handleAddComplementaryCartridge = async () => {
    if (addingCrossSell) return;
    activateVidecol5InSession();
    setAddingCrossSell(true);
    const ok = await addItem("var-car-001-uni", 1);
    setAddingCrossSell(false);
    if (ok) {
      setCrossSellAdded(true);
      window.setTimeout(() => setCrossSellAdded(false), 2200);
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
      {/* Bloque de Precio Transparente: Precio sin cupón vs Con VIDECOL5 */}
      <div className="space-y-2">
        {isEligibleForVidecol5 ? (
          <div className="rounded-2xl border border-emerald-700/25 bg-emerald-50/70 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="display-m tabular-nums text-[#047857]">
                ${priceWithCouponCop.toLocaleString("es-CO")} COP{" "}
                <span className="text-sm font-bold">con VIDECOL5</span>
              </p>
              <span className="rounded-full bg-[#047857] px-2.5 py-0.5 text-[11px] font-bold text-white">
                Bono Piloto -5% (-${discountPerUnitCop.toLocaleString("es-CO")} COP)
              </span>
            </div>
            <p className="mt-1 text-xs font-semibold text-ink">
              {isIndividualFilter
                ? `Precio sin cupón $${basePriceCop.toLocaleString("es-CO")} COP (Antes $359.999 COP). Ahorras $${discountPerUnitCop.toLocaleString("es-CO")} COP adicionales con el bono VIDECOL5.`
                : `Cartucho Aragon para Geyser Euro. $${priceWithCouponCop.toLocaleString("es-CO")} COP con VIDECOL5. Precio sin cupón $${basePriceCop.toLocaleString("es-CO")} COP (Antes $54.999 COP).`}
            </p>
            {isIndividualFilter && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-800/15 bg-white px-3 py-2 text-[11px] text-ink">
                <span className="font-extrabold text-[#047857]">
                  💧 Solo $101 COP por litro de agua pura
                </span>
                <span className="text-mute">
                  · 1 cartucho (3.000 L) = 150 botellones de 20 L · Ahorras más de{" "}
                  <strong className="text-ink">$1.050.000 COP al año</strong> vs. comprar botellones.
                </span>
              </div>
            )}
            <p className="mt-1.5 text-[11px] text-mute">
              Condiciones bono VIDECOL5: 5% sobre FIL-001-IND y CAR-001-UNI · Vigente del 24 nov 2026 al 31 ene 2027 (sujeto a inventario disponible) · 1 uso por pedido · No acumulable con packs, tarifas mayoristas ni flete.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-baseline gap-3">
            <p className="display-m tabular-nums text-ink">
              {formatMoney(selectedVariant?.price ?? product.priceRange.minVariantPrice)}
            </p>
            {selectedVariant?.compareAtPrice && (
              <p className="text-base text-mute line-through tabular-nums">
                {formatMoney(selectedVariant.compareAtPrice)}
              </p>
            )}
          </div>
        )}

        {isPackOfThree && (
          <div className="rounded-xl border border-emerald-800/20 bg-bone-2 p-3 text-xs text-ink">
            <strong>Pack Anual x 3 cartuchos (9.000 L · $124.999 COP):</strong> Equivale a{" "}
            <strong>$41.666 COP por cartucho</strong>. Ahorras{" "}
            <strong>$9.998 COP</strong> frente a 3 unidades individuales sin cupón ($134.997 COP) y{" "}
            <strong>$3.248 COP</strong> frente a 3 unidades con bono ($128.247 COP). Precio especial de pack no acumulable con el cupón VIDECOL5.
          </div>
        )}

        {isFamilyPack && (
          <div className="rounded-xl border border-emerald-800/20 bg-bone-2 p-3 text-xs text-ink">
            <strong>Contenido exacto del Pack Familiar (9.000 L · $379.999 COP):</strong> Incluye{" "}
            <strong>1 Filtro purificador con su cartucho Aragon ya instalado + 2 cartuchos de repuesto adicionales</strong>{" "}
            (<strong>3 cartuchos en total</strong>). Ahorras <strong>$29.998 COP</strong> frente a comprarlos por separado ($409.997 COP). Precio de pack no acumulable con el cupón VIDECOL5.
          </div>
        )}

        {isEcological && (
          <div className="rounded-xl border border-emerald-800/20 bg-emerald-50/50 p-3 text-xs text-ink">
            <p className="font-semibold text-[#047857]">
              Elige el empaque y consulta cuánto cuesta cada unidad.
            </p>
            <p className="mt-0.5 text-mute">
              Materiales certificados por SKU ({product.sustainability?.materialBase ?? "Fibra vegetal compostable"} ·{" "}
              {product.sustainability?.certificationStandard ?? "Norma Ley 2232 Colombia"}).
            </p>
          </div>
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
                    "rounded-xl border px-4 py-2 text-left text-xs font-semibold transition-colors sm:text-sm",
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

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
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

        {isEligibleForVidecol5 ? (
          <>
            <button
              type="button"
              onClick={handleApplyCouponAndAdd}
              disabled={!selectedVariant?.availableForSale || adding || buyingNow}
              className="btn flex-1 bg-[#047857] text-white hover:bg-[#065f46]"
            >
              {!selectedVariant?.availableForSale ? (
                "Agotado"
              ) : added ? (
                <>
                  <CheckIcon size={16} />
                  <span>Bono VIDECOL5 aplicado y agregado</span>
                </>
              ) : adding ? (
                "Aplicando bono…"
              ) : (
                `Aplicar bono y agregar · $${(priceWithCouponCop * quantity).toLocaleString("es-CO")} COP`
              )}
            </button>

            <button
              type="submit"
              disabled={!selectedVariant?.availableForSale || adding || buyingNow}
              className="btn btn-secondary sm:w-auto"
            >
              {isIndividualCartridge ? "Agregar mi repuesto" : "Agregar sin bono"}
            </button>
          </>
        ) : (
          <>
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
          </>
        )}
      </div>

      {couponApplied && isEligibleForVidecol5 && (
        <p className="text-xs font-semibold text-[#047857]">
          ✓ Bono VIDECOL5 activo en tu sesión. El descuento del 5% se aplicará automáticamente en tu carrito y checkout.
        </p>
      )}

      {/* Recomendación complementaria voluntaria en la ficha del filtro individual */}
      {isIndividualFilter && (
        <div className="rounded-2xl border border-emerald-800/20 bg-bone-2 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-md">
              <p className="font-bold text-ink">
                ¿Quieres un cartucho adicional?
              </p>
              <p className="mt-0.5 text-mute">
                El kit individual ya incluye uno instalado (3.000 L). Añade un repuesto adicional por{" "}
                <strong className="text-[#047857]">$42.749 COP con el bono VIDECOL5</strong> (precio sin cupón $44.999 COP).
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddComplementaryCartridge}
              disabled={addingCrossSell}
              className="rounded-xl border border-[#047857] bg-white px-3.5 py-2 text-xs font-bold text-[#047857] hover:bg-emerald-50 disabled:opacity-50"
            >
              {crossSellAdded
                ? "✓ Repuesto agregado ($42.749)"
                : addingCrossSell
                  ? "Agregando…"
                  : "+ Agregar mi repuesto ($42.749)"}
            </button>
          </div>
        </div>
      )}

      {/* CTA separado para negocios / mayoristas en la línea ecológica */}
      {isEcological && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-bone-2 p-4 text-xs">
          <div>
            <p className="font-bold text-ink">¿Compras para restaurante, cafetería o empresa?</p>
            <p className="text-mute">
              Las tarifas mayoristas por caja o volumen se cotizan por separado de los bonos minoristas.
            </p>
          </div>
          <Link
            href="/distribuidores"
            className="rounded-xl bg-ink px-3.5 py-2 font-bold text-bone hover:opacity-90"
          >
            Solicitar precio por caja →
          </Link>
        </div>
      )}

      {/* Sello de Confianza y Política Clara de Envío */}
      <div className="rounded-2xl border border-[#047857]/30 bg-[#ECFDF5] p-4 text-xs">
        <div className="flex items-center gap-2 font-bold text-[#047857]">
          <span>🚚 Política Oficial de Envío VIDECOL</span>
        </div>
        <p className="mt-1 leading-relaxed text-ink/85">
          Envío gratis pagando en línea. En contraentrega pagas el envío hoy y los productos al recibir.
        </p>
      </div>
    </form>
  );
}
