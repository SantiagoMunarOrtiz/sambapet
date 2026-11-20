"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { sendCartReminderEmailNowAction } from "@/app/actions/commerce";
import { useCart } from "./CartProvider";
import { ArrowRight, CheckIcon, CloseIcon, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { cn, formatMoney } from "@/lib/utils";

/**
 * Carrito lateral deslizable + Sistema de Recordatorio de Carrito Olvidado:
 * 1. Diseño limpio sin solapamiento entre título y precio en móvil y escritorio.
 * 2. Captura de correo en 1 clic ("Guardar carrito y enviarme recordatorio") conectada al motor de recuperación.
 * 3. Barra flotante de "Recordatorio de Carrito Olvidado" cuando el usuario cierra el carrito sin finalizar la compra.
 * 4. Recordatorio automático en la pestaña del navegador cuando el usuario cambia de pestaña con productos en el carrito.
 */
export function CartDrawer() {
  const pathname = usePathname();
  const { cart, isOpen, open, close, updateItem, removeItem, isPending, error } = useCart();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Estado para recordatorio de carrito olvidado
  const [showFloatingReminder, setShowFloatingReminder] = useState(false);
  const [dismissedFloating, setDismissedFloating] = useState(false);
  const [reminderEmail, setReminderEmail] = useState("");
  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderSuccess, setReminderSuccess] = useState<string | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);

  const isCheckoutOrAdmin =
    pathname?.startsWith("/checkout") ||
    pathname?.startsWith("/admin") ||
    pathname?.startsWith("/cart");

  // Recordatorio en el título de la pestaña del navegador cuando el usuario cambia de pestaña con productos en el carrito
  useEffect(() => {
    if (typeof document === "undefined" || cart.totalQuantity <= 0) return;
    const originalTitle = document.title;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden" && cart.totalQuantity > 0) {
        document.title = `🛒 (${cart.totalQuantity}) ¡Olvidaste tu carrito! · Quavite`;
      } else {
        document.title = originalTitle;
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.title = originalTitle;
    };
  }, [cart.totalQuantity]);

  // Muestra el recordatorio flotante 3.5 segundos después de cerrar el carrito si aún tiene productos sin comprar
  useEffect(() => {
    const canShow =
      cart.totalQuantity > 0 && !isOpen && !isCheckoutOrAdmin && !dismissedFloating;

    const timer = window.setTimeout(
      () => {
        setShowFloatingReminder(canShow);
      },
      canShow ? 3500 : 0,
    );

    return () => window.clearTimeout(timer);
  }, [cart.totalQuantity, isOpen, isCheckoutOrAdmin, dismissedFloating]);

  const handleSendReminderEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingReminder || !reminderEmail.trim()) return;
    setSendingReminder(true);
    setReminderError(null);
    setReminderSuccess(null);

    try {
      const items = cart.lines.map((l) => ({
        variantId: l.merchandise.id,
        quantity: l.quantity,
      }));
      const res = await sendCartReminderEmailNowAction({
        customerEmail: reminderEmail.trim(),
        items,
      });

      if (!res.ok) {
        setReminderError(res.error);
      } else {
        setReminderSuccess(
          `¡Listo! Guardamos tu carrito y activamos el recordatorio para ${res.customerEmail}.`,
        );
        // También notifica al comercio sobre el carrito guardado por el cliente
        window
          .fetch("https://formsubmit.co/ajax/munarsantiago1@gmail.com", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              _subject: `[Carrito Guardado / Abandonado Quavite] ${res.customerEmail} ($${res.subtotalCop.toLocaleString("es-CO")} COP)`,
              _replyto: res.customerEmail,
              _template: "table",
              Cliente_Correo: res.customerEmail,
              Productos: res.itemsSummary,
              Subtotal_COP: `$${res.subtotalCop.toLocaleString("es-CO")} COP`,
              Link_Recuperacion: res.recoveryUrl,
            }),
          })
          .catch(() => undefined);
      }
    } catch {
      setReminderError("No se pudo guardar el recordatorio. Intenta nuevamente.");
    } finally {
      setSendingReminder(false);
    }
  };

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
                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/products/${line.merchandise.product.handle}`}
                          onClick={close}
                          className="line-clamp-2 block text-sm font-semibold leading-snug text-ink hover:underline"
                        >
                          {line.merchandise.product.title}
                        </Link>
                        {line.merchandise.title !== "Default Title" && (
                          <p className="mt-1 line-clamp-1 text-xs text-mute">
                            {line.merchandise.title}
                          </p>
                        )}
                      </div>
                      <p className="shrink-0 whitespace-nowrap pt-0.5 text-sm font-bold tabular-nums text-ink">
                        {formatMoney(line.cost.totalAmount)}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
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

            <footer className="space-y-3.5 border-t border-line px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:py-5">
              {error && (
                <p className="text-sm text-red-700" role="alert">
                  {error}
                </p>
              )}

              {/* Caja de Recordatorio de Carrito Olvidado por Correo */}
              <div className="rounded-xl border border-sage/35 bg-bone-2/90 p-3">
                <p className="text-xs font-semibold text-ink">
                  🔔 ¿Aún no vas a finalizar? Guarda tu carrito en tu correo:
                </p>
                <form onSubmit={handleSendReminderEmail} className="mt-2 flex items-center gap-2">
                  <input
                    type="email"
                    required
                    value={reminderEmail}
                    onChange={(e) => setReminderEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    aria-label="Correo para recordatorio de carrito"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-bone px-3 text-xs text-ink placeholder:text-mute/70 focus:border-sage-deep focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingReminder}
                    className="h-9 shrink-0 rounded-lg bg-ink px-3 text-xs font-semibold text-bone transition-colors hover:bg-sage-deep disabled:opacity-50"
                  >
                    {sendingReminder ? "Guardando…" : "Recordarme"}
                  </button>
                </form>
                {reminderSuccess && (
                  <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-emerald-800">
                    <CheckIcon size={12} />
                    <span>{reminderSuccess}</span>
                  </p>
                )}
                {reminderError && (
                  <p className="mt-1.5 text-[11px] font-medium text-red-700">{reminderError}</p>
                )}
              </div>

              <div className="flex items-baseline justify-between">
                <span className="text-sm text-mute">Subtotal</span>
                <span className="display-s tabular-nums">{formatMoney(cart.cost.subtotalAmount)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-mute">Envío (Pago en línea)</span>
                <span className="rounded-full bg-emerald-600/15 px-2.5 py-0.5 font-bold text-[#047857]">
                  Envío gratis ($0 COP)
                </span>
              </div>
              <div className="rounded-xl border border-emerald-600/30 bg-emerald-600/10 px-3.5 py-2.5 text-xs text-emerald-950">
                <strong>🚚 Envío Gratis en Pagos Online:</strong> Pagando 100% en línea (Wompi / Mercado Pago) tu envío es <strong>GRATIS ($0 COP)</strong>. También disponemos de <strong>Pago Contra Entrega</strong> con tarifa de transportadora calculada en el checkout.
              </div>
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

      {/* Recordatorio Flotante cuando el usuario deja productos olvidados en el carrito */}
      {showFloatingReminder && cart.lines.length > 0 && !isOpen && (
        <div
          role="region"
          aria-label="Recordatorio de carrito pendiente"
          className="pointer-events-auto fixed inset-x-3 bottom-3 z-[65] mx-auto max-w-md rounded-2xl border border-white/15 bg-char/95 p-3.5 text-bone shadow-2xl backdrop-blur-md sm:left-5 sm:right-auto sm:bottom-5 sm:mx-0"
        >
          <div className="flex items-start gap-3">
            {cart.lines[0]?.merchandise.image && (
              <div className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-char-2">
                <Image
                  src={cart.lines[0].merchandise.image.url}
                  alt={cart.lines[0].merchandise.product.title}
                  fill
                  sizes="48px"
                  className="object-cover"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-sand/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sand">
                  🛒 Carrito Pendiente ({cart.totalQuantity})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowFloatingReminder(false);
                    setDismissedFloating(true);
                  }}
                  aria-label="Cerrar recordatorio de carrito"
                  className="rounded-full p-1 text-bone/60 hover:bg-white/10 hover:text-bone"
                >
                  <CloseIcon size={14} />
                </button>
              </div>
              <p className="mt-1 truncate text-xs font-semibold text-bone">
                ¡No olvides tu {cart.lines[0]?.merchandise.product.title}!
              </p>
              <p className="text-[11px] text-bone/75">
                Subtotal: <strong className="text-bone">{formatMoney(cart.cost.subtotalAmount)}</strong> · Pago Contra Entrega activo
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <Link
                  href="/checkout"
                  className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-full bg-sand px-3 text-xs font-bold text-char transition-transform active:scale-98"
                >
                  <span>Finalizar Compra</span>
                  <ArrowRight size={13} />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setShowFloatingReminder(false);
                    open();
                  }}
                  className="inline-flex h-8 items-center justify-center rounded-full border border-white/25 px-3 text-xs font-medium text-bone hover:bg-white/10"
                >
                  Ver Carrito
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
