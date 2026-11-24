"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { restoreAbandonedCartAction } from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { formatMoney } from "@/lib/utils";

export function CartPageClient() {
  const { cart, addItem, updateItem, removeItem, isPending, error } = useCart();
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [activeCouponCode, setActiveCouponCode] = useState<string>("");

  useEffect(() => {
    const readCoupon = () => {
      try {
        const saved = window.sessionStorage.getItem("videcol_active_coupon_v1") ?? "";
        setActiveCouponCode(saved.trim().toUpperCase());
      } catch {
        // Ignore storage error
      }
    };
    const rafId = window.requestAnimationFrame(readCoupon);
    window.addEventListener("videcol-coupon-change", readCoupon);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("videcol-coupon-change", readCoupon);
    };
  }, []);

  const eligibleSubtotalForVidecol5 = cart.lines.reduce((sum, l) => {
    const isIndivEligible =
      l.merchandise.id === "var-fil-001-ind" || l.merchandise.id === "var-car-001-uni";
    return isIndivEligible ? sum + Number(l.cost.totalAmount.amount) : sum;
  }, 0);
  const videcol5DiscountCop =
    activeCouponCode === "VIDECOL5" && eligibleSubtotalForVidecol5 > 0
      ? Math.round(eligibleSubtotalForVidecol5 * 0.05)
      : 0;
  const subtotalNumCop = Number(cart.cost.subtotalAmount.amount) || 0;
  const netMerchandiseCop = Math.max(0, subtotalNumCop - videcol5DiscountCop);
  const hasFilterInCart = cart.lines.some((l) => l.merchandise.id === "var-fil-001-ind");
  const hasSpareCartridgeInCart = cart.lines.some(
    (l) => l.merchandise.id === "var-car-001-uni" || l.merchandise.id === "var-car-001-anu",
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const recoverToken = params.get("recover");
    if (!recoverToken) return;

    restoreAbandonedCartAction(recoverToken)
      .then((res) => {
        if (res.ok) {
          setRecoveryNotice(
            `¡Hemos restaurado tu carrito guardado (${res.cart.totalQuantity} artículo${res.cart.totalQuantity === 1 ? "" : "s"})!`,
          );
          window.location.replace("/cart");
        } else {
          setRecoveryNotice(res.error);
        }
      })
      .catch(() => undefined);
  }, []);

  if (cart.lines.length === 0) {
    return (
      <div className="rounded-3xl border border-line bg-bone-2/60 px-6 py-16 text-center">
        <h2 className="display-m text-ink">Tu carrito está vacío.</h2>
        <p className="mx-auto mt-3 max-w-md text-sm text-mute">
          Explora nuestros sistemas de filtración de grifo Geyser Euro y cartuchos purificadores VIDECOL para agregar productos a tu pedido.
        </p>
        <Link href="/products" className="btn btn-primary mt-8">
          Ver Purificadores
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {recoveryNotice && (
        <div className="rounded-2xl border border-sage/40 bg-sage/15 px-5 py-3.5 text-xs font-semibold text-sage-deep">
          {recoveryNotice}
        </div>
      )}
      <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
      <ul className={`divide-y divide-line border-t border-line lg:col-span-8 ${isPending ? "opacity-85" : ""}`}>
        {cart.lines.map((line) => (
          <li key={line.id} className="flex gap-4 py-5 sm:gap-5 sm:py-6">
            <Link
              href={`/products/${line.merchandise.product.handle}`}
              className="relative aspect-[4/5] w-22 shrink-0 overflow-hidden rounded-xl border border-line bg-bone-2 sm:w-28"
            >
              {line.merchandise.image && (
                <Image
                  src={line.merchandise.image.url}
                  alt={line.merchandise.image.altText ?? line.merchandise.product.title}
                  fill
                  sizes="112px"
                  className="object-cover"
                />
              )}
            </Link>

            <div className="flex min-w-0 flex-1 flex-col justify-between">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/products/${line.merchandise.product.handle}`}
                    className="display-s line-clamp-2 block text-ink hover:underline"
                  >
                    {line.merchandise.product.title}
                  </Link>
                  {line.merchandise.title !== "Default Title" && (
                    <p className="mt-1 text-sm text-mute">{line.merchandise.title}</p>
                  )}
                </div>
                <p className="shrink-0 whitespace-nowrap font-bold tabular-nums text-ink">
                  {formatMoney(line.cost.totalAmount)}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between">
                <div className="inline-flex items-center rounded-full border border-line bg-bone">
                  <button
                    type="button"
                    onClick={() => updateItem(line.id, line.quantity - 1)}
                    className="grid size-9 place-items-center rounded-full hover:bg-ink/5"
                    aria-label={`Disminuir cantidad de ${line.merchandise.product.title}`}
                  >
                    <MinusIcon />
                  </button>
                  <span className="w-8 text-center text-sm tabular-nums">{line.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateItem(line.id, line.quantity + 1)}
                    className="grid size-9 place-items-center rounded-full hover:bg-ink/5"
                    aria-label={`Aumentar cantidad de ${line.merchandise.product.title}`}
                  >
                    <PlusIcon />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => removeItem(line.id)}
                  className="link-underline text-sm text-mute hover:text-ink"
                >
                  Eliminar
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <aside className="rounded-2xl border border-line bg-bone-2 p-6 sm:p-8 lg:col-span-4">
        <h2 className="display-s text-ink">Resumen del Pedido</h2>
        {error && (
          <p className="mt-3 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}
        {/* In-Cart Smart Upsell en /cart */}
        {hasFilterInCart && !hasSpareCartridgeInCart && (
          <div className="mt-4 rounded-xl border border-emerald-700/25 bg-bone p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-ink">
                  💡 ¿Quieres un cartucho de repuesto adicional (+3.000 L)?
                </p>
                <p className="mt-0.5 text-[11px] text-mute">
                  Llévalo hoy por <strong className="text-[#047857]">$42.749 COP con VIDECOL5</strong> (precio sin cupón $44.999 COP).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
                    window.dispatchEvent(
                      new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }),
                    );
                    setActiveCouponCode("VIDECOL5");
                  } catch {
                    // Ignore storage error
                  }
                  void addItem("var-car-001-uni", 1);
                }}
                className="rounded-lg border border-[#047857] bg-white px-3 py-1.5 text-xs font-bold text-[#047857] hover:bg-emerald-50"
              >
                + Agregar repuesto ($42.749)
              </button>
            </div>
          </div>
        )}

        {/* Bloque Aplicar Bono VIDECOL5 en /cart */}
        <div className="mt-5 rounded-xl border border-emerald-700/25 bg-emerald-50/70 p-3.5 text-xs">
          {videcol5DiscountCop > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-[#047857]">
                  ✓ Bono VIDECOL5 aplicado. Ahorraste ${videcol5DiscountCop.toLocaleString("es-CO")} COP
                </p>
                <p className="mt-0.5 text-[11px] text-mute">
                  5% de descuento sobre tus unidades individuales elegibles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.sessionStorage.removeItem("videcol_active_coupon_v1");
                    window.dispatchEvent(new CustomEvent("videcol-coupon-change", { detail: "" }));
                    setActiveCouponCode("");
                  } catch {
                    // Ignore storage error
                  }
                }}
                className="text-[11px] font-semibold text-mute underline hover:text-ink"
              >
                Quitar
              </button>
            </div>
          ) : eligibleSubtotalForVidecol5 > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-ink">Bono piloto VIDECOL5 (-5%)</p>
                <p className="mt-0.5 text-[11px] text-mute">
                  Ahorra ${Math.round(eligibleSubtotalForVidecol5 * 0.05).toLocaleString("es-CO")} COP en tu pedido.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
                    window.dispatchEvent(
                      new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }),
                    );
                    setActiveCouponCode("VIDECOL5");
                  } catch {
                    // Ignore storage error
                  }
                }}
                className="rounded-lg bg-[#047857] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#065F46]"
              >
                Aplicar bono
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-mute">
              El bono <strong>VIDECOL5</strong> (-5%) aplica sobre las unidades individuales FIL-001-IND y CAR-001-UNI; no es acumulable con packs ni tarifas mayoristas.
            </p>
          )}
        </div>

        <div className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
          <div className="flex items-baseline justify-between">
            <span className="text-mute">Subtotal productos</span>
            <span className="font-mono font-semibold tabular-nums text-ink">
              {formatMoney(cart.cost.subtotalAmount)}
            </span>
          </div>
          {videcol5DiscountCop > 0 && (
            <div className="flex items-baseline justify-between font-semibold text-[#047857]">
              <span>Descuento (VIDECOL5 -5%)</span>
              <span className="font-mono tabular-nums">
                -${videcol5DiscountCop.toLocaleString("es-CO")} COP
              </span>
            </div>
          )}
          <div className="flex items-baseline justify-between border-t border-line pt-2.5">
            <span className="font-bold text-ink">Total mercancía</span>
            <span className="display-s tabular-nums text-ink">
              ${netMerchandiseCop.toLocaleString("es-CO")} COP
            </span>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs">
          <span className="text-mute">Envío (Pagando en línea)</span>
          <span className="rounded-full bg-emerald-600/15 px-2.5 py-0.5 font-bold text-[#047857]">
            Envío gratis ($0 COP)
          </span>
        </div>
        <div className="mt-4 rounded-xl border border-[#047857]/30 bg-[#ECFDF5] p-3.5 text-xs text-emerald-950">
          Envío gratis pagando en línea. En contraentrega pagas el envío hoy y los productos al recibir.
        </div>

        <div className="mt-6 space-y-3">
          <Link href={cart.checkoutUrl ?? "/checkout"} className="btn btn-primary w-full">
            Finalizar compra
          </Link>
          <Link href="/products" className="btn btn-secondary w-full">
            Seguir comprando
          </Link>
        </div>
      </aside>
      </div>
    </div>
  );
}
