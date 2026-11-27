"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { restoreAbandonedCartAction } from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { ArrowRight, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { formatMoney } from "@/lib/utils";
import { site } from "@/lib/utils/site";

export function CartPageClient() {
  const { cart, updateItem, removeItem, isPending, error } = useCart();
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  const subtotalNumCop = Number(cart.cost.subtotalAmount.amount) || 0;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const recoverToken = params.get("recover");
    if (!recoverToken) return;

    restoreAbandonedCartAction(recoverToken)
      .then((res) => {
        if (res.ok) {
          setRecoveryNotice(
            `¡Hemos restaurado tu carrito guardado de Samba Pet (${res.cart.totalQuantity} artículo${res.cart.totalQuantity === 1 ? "" : "s"})!`,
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
      <div className="rounded-3xl border border-line bg-white px-6 py-16 text-center shadow-2xs">
        <div className="mx-auto grid size-16 place-items-center overflow-hidden rounded-full border border-line bg-[#FFF8F0] p-1.5">
          <Image
            src={site.logo}
            alt="Logo Samba Pet"
            width={56}
            height={56}
            className="h-full w-full object-contain"
          />
        </div>
        <h2 className="display-m mt-4 text-[#192B46]">Tu carrito está vacío.</h2>
        <p className="mx-auto mt-3 max-w-md text-sm text-[#273447]">
          Explora nuestras galletas de hígado horneadas, alimento seco balanceado y accesorios dispensadores para perros en Samba Pet.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/products" className="btn btn-primary arrow-link">
            Ver productos para perros <ArrowRight />
          </Link>
          <Link href="/distribuidores" className="btn btn-secondary">
            Cotizar por volumen
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {recoveryNotice && (
        <div className="rounded-2xl border border-[#B94417]/30 bg-white px-5 py-3.5 text-xs font-semibold text-[#B94417]">
          {recoveryNotice}
        </div>
      )}
      <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
        <ul
          className={`divide-y divide-line rounded-3xl border border-line bg-white p-5 sm:p-7 lg:col-span-8 ${
            isPending ? "opacity-85" : ""
          }`}
        >
          {cart.lines.map((line) => (
            <li key={line.id} className="flex gap-4 py-5 first:pt-0 last:pb-0 sm:gap-5">
              <Link
                href={`/products/${line.merchandise.product.handle}`}
                className="relative aspect-square w-22 shrink-0 overflow-hidden rounded-xl border border-line bg-[#FFF8F0] sm:w-28"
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
                      className="display-s line-clamp-2 block text-[#192B46] hover:text-[#B94417]"
                    >
                      {line.merchandise.product.title}
                    </Link>
                    <p className="mt-1 inline-block rounded-lg bg-[#FFF8F0] px-2.5 py-1 text-xs font-bold text-[#B94417]">
                      Presentación elegida: {line.merchandise.title}
                    </p>
                  </div>
                  <p className="shrink-0 whitespace-nowrap font-mono font-bold tabular-nums text-[#192B46]">
                    {formatMoney(line.cost.totalAmount)}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <div className="inline-flex items-center rounded-full border border-line bg-[#FFF8F0]">
                    <button
                      type="button"
                      onClick={() => updateItem(line.id, line.quantity - 1)}
                      className="grid size-9 place-items-center rounded-full text-[#192B46] hover:bg-[#192B46]/5"
                      aria-label={`Disminuir cantidad de ${line.merchandise.product.title}`}
                    >
                      <MinusIcon />
                    </button>
                    <span className="w-8 text-center font-mono text-sm font-bold tabular-nums text-[#192B46]">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateItem(line.id, line.quantity + 1)}
                      className="grid size-9 place-items-center rounded-full text-[#192B46] hover:bg-[#192B46]/5"
                      aria-label={`Aumentar cantidad de ${line.merchandise.product.title}`}
                    >
                      <PlusIcon />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(line.id)}
                    className="link-underline text-sm font-medium text-[#273447] hover:text-[#B94417]"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <aside className="rounded-3xl border border-line bg-white p-6 shadow-xs sm:p-8 lg:col-span-4">
          <h2 className="display-s text-[#192B46]">Resumen Antes de Pagar</h2>
          {error && (
            <p className="mt-3 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}

          <dl className="mt-5 space-y-3 border-t border-line pt-4 text-xs sm:text-sm">
            <div className="flex items-center justify-between text-[#273447]">
              <dt>Artículos y presentaciones:</dt>
              <dd className="font-bold text-[#192B46]">{cart.totalQuantity} uds/cajas</dd>
            </div>
            <div className="flex items-center justify-between text-[#273447]">
              <dt>Subtotal productos:</dt>
              <dd className="font-mono font-bold text-[#192B46]">
                ${subtotalNumCop.toLocaleString("es-CO")} COP
              </dd>
            </div>
            <div className="flex items-center justify-between text-[#273447]">
              <dt>Flete / Envío (Pago en línea):</dt>
              <dd className="font-bold text-emerald-800">Envío Gratis ($0 COP)</dd>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-3 text-base font-bold text-[#192B46]">
              <dt>Total a pagar (IVA incl.):</dt>
              <dd className="font-mono text-lg text-[#B94417]">
                ${subtotalNumCop.toLocaleString("es-CO")} COP
              </dd>
            </div>
          </dl>

          <p className="mt-3 rounded-xl bg-[#FFF8F0] p-3 text-xs leading-relaxed text-[#273447]">
            En el siguiente paso podrás confirmar tu ciudad en Colombia, ver el flete exacto si prefieres Pago Contra Entrega y completar tu compra a nombre de <strong>{site.legalName}</strong>.
          </p>

          <div className="mt-5 space-y-2.5">
            <Link href="/checkout" className="btn btn-primary arrow-link w-full">
              Continuar al pago seguro <ArrowRight />
            </Link>
            <Link href="/products" className="btn btn-secondary w-full text-xs">
              Seguir viendo productos para perros
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
