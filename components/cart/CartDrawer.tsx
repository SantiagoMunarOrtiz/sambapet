"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useCart } from "./CartProvider";
import { CloseIcon, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { cn, formatMoney } from "@/lib/utils";

/** Carrito lateral deslizable con bloqueo de scroll, trampa de foco y soporte para áreas seguras en móvil. */
export function CartDrawer() {
  const { cart, isOpen, close, updateItem, removeItem, isPending, error } = useCart();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.documentElement.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
      previouslyFocused?.focus();
    };
  }, [isOpen, close]);

  return (
    <div
      className={cn("fixed inset-0 z-[70]", isOpen ? "pointer-events-auto" : "pointer-events-none")}
      aria-hidden={!isOpen}
    >
      <div
        onClick={close}
        className={cn(
          "absolute inset-0 bg-char/45 backdrop-blur-[2px] transition-opacity duration-500",
          isOpen ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Carrito de compras"
        inert={!isOpen}
        className={cn(
          "absolute right-0 top-0 flex h-full w-full max-w-[440px] flex-col bg-bone shadow-2xl transition-transform duration-[650ms] ease-[var(--ease-out-expo)]",
          isOpen ? "translate-x-0" : "translate-x-full",
        )}
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6 sm:py-5">
          <h2 className="display-s">
            Carrito <span className="text-mute">({cart.totalQuantity})</span>
          </h2>
          <button
            ref={closeRef}
            id="cart-close"
            onClick={close}
            className="grid size-10 place-items-center rounded-full transition-colors hover:bg-ink/5"
            aria-label="Cerrar carrito"
          >
            <CloseIcon />
          </button>
        </header>

        {cart.lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center sm:px-8">
            <p className="display-s">Tu carrito está vacío.</p>
            <p className="text-sm text-mute">
              Explora nuestros sistemas de filtración de grifo y cartuchos purificadores Quavite.
            </p>
            <Link href="/products" onClick={close} className="btn btn-primary">
              Ver Purificadores
            </Link>
          </div>
        ) : (
          <>
            <ul className={cn("flex-1 divide-y divide-line overflow-y-auto px-5 sm:px-6", isPending && "opacity-90")}>
              {cart.lines.map((line, index) => (
                <li
                  key={line.id}
                  style={{ transitionDelay: isOpen ? `${110 + index * 55}ms` : "0ms" }}
                  className={cn(
                    "flex gap-4 py-4 transition-[opacity,transform] duration-500 ease-[var(--ease-out-expo)] sm:py-5",
                    isOpen ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
                  )}
                >
                  <Link
                    href={`/products/${line.merchandise.product.handle}`}
                    onClick={close}
                    className="relative aspect-[4/5] w-20 shrink-0 overflow-hidden rounded-md bg-bone-2"
                  >
                    {line.merchandise.image && (
                      <Image
                        src={line.merchandise.image.url}
                        alt={line.merchandise.image.altText ?? line.merchandise.product.title}
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    )}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/products/${line.merchandise.product.handle}`}
                          onClick={close}
                          className="truncate font-medium hover:underline"
                        >
                          {line.merchandise.product.title}
                        </Link>
                        {line.merchandise.title !== "Default Title" && (
                          <p className="text-sm text-mute">{line.merchandise.title}</p>
                        )}
                      </div>
                      <p className="shrink-0 text-sm font-medium tabular-nums">
                        {formatMoney(line.cost.totalAmount)}
                      </p>
                    </div>
                    <div className="mt-auto flex items-center justify-between pt-3">
                      <div className="flex items-center rounded-full border border-line">
                        <button
                          onClick={() => updateItem(line.id, line.quantity - 1)}
                          className="grid size-9 place-items-center rounded-full transition-colors hover:bg-ink/5"
                          aria-label={`Disminuir cantidad de ${line.merchandise.product.title}`}
                        >
                          <MinusIcon />
                        </button>
                        <span className="w-7 text-center text-sm tabular-nums" aria-live="polite">
                          {line.quantity}
                        </span>
                        <button
                          onClick={() => updateItem(line.id, line.quantity + 1)}
                          className="grid size-9 place-items-center rounded-full transition-colors hover:bg-ink/5"
                          aria-label={`Aumentar cantidad de ${line.merchandise.product.title}`}
                        >
                          <PlusIcon />
                        </button>
                      </div>
                      <button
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

            <footer className="space-y-4 border-t border-line px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:py-6">
              {error && (
                <p className="text-sm text-red-700" role="alert">
                  {error}
                </p>
              )}
              <div className="flex items-baseline justify-between">
                <span className="text-mute">Subtotal</span>
                <span className="display-s tabular-nums">{formatMoney(cart.cost.subtotalAmount)}</span>
              </div>
              <div className="rounded-xl border border-emerald-600/30 bg-emerald-600/10 px-3.5 py-2.5 text-xs text-emerald-950">
                <strong>📦 Pago Contra Entrega Disponible:</strong> Puedes pedir ahora sin tarjeta y pagar al recibir en tu casa, o pagar online con Wompi (PSE / Nequi / Tarjetas).
              </div>
              <p className="text-xs text-mute">
                Envío gratis en Colombia por compras desde $250.000 COP.
              </p>
              {cart.checkoutUrl ? (
                <Link
                  id="cart-checkout"
                  href={cart.checkoutUrl}
                  onClick={close}
                  className="btn btn-primary w-full"
                >
                  Finalizar Compra
                </Link>
              ) : (
                <Link
                  id="cart-checkout"
                  href="/checkout"
                  onClick={close}
                  className="btn btn-primary w-full"
                >
                  Finalizar Compra
                </Link>
              )}
              <button onClick={close} className="btn btn-ghost w-full">
                Seguir Comprando
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
