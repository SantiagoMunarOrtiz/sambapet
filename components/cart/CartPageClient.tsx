"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { restoreAbandonedCartAction } from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { formatMoney } from "@/lib/utils";

export function CartPageClient() {
  const { cart, updateItem, removeItem, isPending, error } = useCart();
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const recoverToken = params.get("recover");
    if (!recoverToken) return;

    restoreAbandonedCartAction(recoverToken)
      .then((res) => {
        if (res.ok) {
          setRecoveryNotice(
            `¡Hemos restaurado tu carrito guardado para ${res.cart.customerEmail}!`,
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
          Explora nuestros sistemas de filtración de grifo y cartuchos purificadores Quavite para agregar productos a tu pedido.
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
        <div className="mt-6 flex items-baseline justify-between border-t border-line pt-5">
          <span className="text-sm text-mute">Subtotal</span>
          <span className="display-s tabular-nums text-ink">
            {formatMoney(cart.cost.subtotalAmount)}
          </span>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs">
          <span className="text-mute">Envío (Pago 100% Online)</span>
          <span className="rounded-full bg-emerald-600/15 px-2.5 py-0.5 font-bold text-[#047857]">
            Envío gratis ($0 COP)
          </span>
        </div>
        <div className="mt-4 rounded-xl border border-emerald-600/30 bg-emerald-600/10 p-3.5 text-xs text-emerald-950">
          <strong>🚚 Envío Gratis en Pagos Online:</strong> Pagando tu pedido en línea con Wompi o Mercado Pago disfrutas de <strong>Envío gratis ($0 COP)</strong> a toda Colombia. Si eliges <strong>Pago Contra Entrega</strong>, verás el valor exacto del envío con Coordinadora antes de confirmar.
        </div>

        <div className="mt-6 space-y-3">
          <Link href={cart.checkoutUrl ?? "/checkout"} className="btn btn-primary w-full">
            Finalizar Compra Segura
          </Link>
          <Link href="/products" className="btn btn-ghost w-full">
            Seguir Comprando
          </Link>
        </div>
      </aside>
      </div>
    </div>
  );
}
