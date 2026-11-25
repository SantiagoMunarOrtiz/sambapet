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
  const { cart, isOpen, open, close, addItem, updateItem, removeItem, isPending, error } = useCart();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Estado para recordatorio de carrito olvidado (hidratación segura sin mismatch SSR vs Client)
  const [hasMounted, setHasMounted] = useState(false);
  const [showFloatingReminder, setShowFloatingReminder] = useState(false);
  const [dismissedFloating, setDismissedFloating] = useState(false);
  const [reminderEmail, setReminderEmail] = useState("");
  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderSuccess, setReminderSuccess] = useState<string | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [activeCouponCode, setActiveCouponCode] = useState<string>("");
  const [floatingCouponInput, setFloatingCouponInput] = useState<string>("VIDECOL5");
  const [addingPromoFilter, setAddingPromoFilter] = useState(false);
  const [countdownSeconds, setCountdownSeconds] = useState<number>(15 * 60);

  useEffect(() => {
    const readCoupon = () => {
      try {
        const saved = window.sessionStorage.getItem("videcol_active_coupon_v1") ?? "";
        setActiveCouponCode(saved.trim().toUpperCase());
        const wasDismissed =
          window.sessionStorage.getItem("videcol_cart_toast_dismissed") === "1";
        setDismissedFloating(wasDismissed);
      } catch {
        // Ignore storage error
      }
      setHasMounted(true);
    };
    const rafId = window.requestAnimationFrame(readCoupon);
    window.addEventListener("videcol-coupon-change", readCoupon);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("videcol-coupon-change", readCoupon);
    };
  }, []);

  // Temporizador regresivo en vivo (15 minutos en sessionStorage) como estrategia de urgencia para cierre de ventas
  useEffect(() => {
    if (!hasMounted) return;
    const PROMO_DURATION_SEC = 15 * 60;
    const STORAGE_KEY = "videcol_promo_deadline_v1";

    const getRemainingSeconds = () => {
      try {
        const now = Date.now();
        const raw = window.sessionStorage.getItem(STORAGE_KEY);
        let deadline = raw ? Number(raw) : 0;
        if (!deadline || Number.isNaN(deadline) || deadline <= now) {
          deadline = now + PROMO_DURATION_SEC * 1000;
          window.sessionStorage.setItem(STORAGE_KEY, String(deadline));
        }
        return Math.max(1, Math.floor((deadline - now) / 1000));
      } catch {
        return PROMO_DURATION_SEC;
      }
    };

    const rafId = window.requestAnimationFrame(() => {
      setCountdownSeconds(getRemainingSeconds());
    });
    const interval = window.setInterval(() => {
      setCountdownSeconds(getRemainingSeconds());
    }, 1000);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(interval);
    };
  }, [hasMounted]);

  const formattedCountdown = `${String(Math.floor(countdownSeconds / 60)).padStart(2, "0")}:${String(
    countdownSeconds % 60,
  ).padStart(2, "0")}`;
  const countdownProgressPct = Math.min(
    100,
    Math.max(6, Math.round((countdownSeconds / (15 * 60)) * 100)),
  );

  const eligibleSubtotalForVidecol5 = cart.lines.reduce((sum, l) => {
    const isFilterIndiv = l.merchandise.id === "var-fil-001-ind";
    return isFilterIndiv ? sum + Number(l.cost.totalAmount.amount) : sum;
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

  // Solo mostrar el bono flotante en la portada, en la ficha del filtro o si el cliente tiene el filtro en su carrito
  const isEcologicalProductRoute =
    (pathname?.startsWith("/products/") &&
      !pathname.startsWith("/products/quavite-chrome-pro")) ||
    pathname?.startsWith("/collections/ecological-products") ||
    pathname?.startsWith("/collections/compostable");

  const isCheckoutOrAdmin =
    pathname?.startsWith("/checkout") ||
    pathname?.startsWith("/admin") ||
    pathname?.startsWith("/cart") ||
    (isEcologicalProductRoute && !hasFilterInCart);

  // Recordatorio en el título de la pestaña del navegador cuando el usuario cambia de pestaña con productos en el carrito
  useEffect(() => {
    if (typeof document === "undefined" || cart.totalQuantity <= 0) return;
    const originalTitle = document.title;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden" && cart.totalQuantity > 0) {
        document.title = `🛒 (${cart.totalQuantity}) ¡Olvidaste tu carrito! · Bono VIDECOL5`;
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

  // Muestra la ventana flotante de marketing / carrito olvidado a los 3 segundos o ante intención de salida (exit-intent)
  useEffect(() => {
    const canShow = !isOpen && !isCheckoutOrAdmin && !dismissedFloating;

    const timer = window.setTimeout(
      () => {
        setShowFloatingReminder(canShow);
      },
      canShow ? 3000 : 0,
    );

    const handleExitIntent = (ev: MouseEvent) => {
      if (ev.clientY <= 12 && !isOpen && !isCheckoutOrAdmin) {
        setShowFloatingReminder(true);
      }
    };
    document.addEventListener("mouseleave", handleExitIntent);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mouseleave", handleExitIntent);
    };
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
              Explora nuestros sistemas de filtración de grifo Geyser Euro y cartuchos purificadores VIDECOL.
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
                    className="h-9 shrink-0 rounded-lg bg-[#047857] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#065F46] disabled:opacity-50"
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

              {/* In-Cart Smart Upsell cuando lleva filtro sin cartucho adicional */}
              {hasFilterInCart && !hasSpareCartridgeInCart && (
                <div className="rounded-xl border border-emerald-700/25 bg-bone-2 p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-ink">
                        💡 ¿Agregas 1 cartucho de repuesto adicional?
                      </p>
                      <p className="text-[11px] text-mute">
                        Duplica a 6.000 L por solo <strong className="text-[#047857]">$42.749 COP con VIDECOL5</strong> (sin cupón $44.999).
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
                      className="shrink-0 rounded-lg border border-[#047857] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#047857] hover:bg-emerald-50"
                    >
                      + Agregar ($42.749)
                    </button>
                  </div>
                </div>
              )}

              {/* Botón Directo Aplicar Bono VIDECOL5 en Carrito (Solo cuando el carrito contiene el Filtro de Agua) */}
              {eligibleSubtotalForVidecol5 > 0 && (
              <div className="rounded-xl border border-emerald-700/25 bg-emerald-50/70 p-3 text-xs">
                {videcol5DiscountCop > 0 ? (
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#047857]">
                        ✓ Bono VIDECOL5 aplicado. Ahorraste ${videcol5DiscountCop.toLocaleString("es-CO")} COP
                      </p>
                      <p className="text-[11px] text-mute">
                        5% aplicado sobre tu Filtro Purificador Individual.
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
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-ink">Bono Exclusivo Filtro VIDECOL5 (-5%)</p>
                      <p className="text-[11px] text-mute">
                        Ahorra ${Math.round(eligibleSubtotalForVidecol5 * 0.05).toLocaleString("es-CO")} COP en tu purificador.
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
                      className="rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#065F46]"
                    >
                      Aplicar bono
                    </button>
                  </div>
                )}
              </div>
              )}

              <div className="space-y-1.5 text-xs">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-mute">Subtotal productos</span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-ink">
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
                <div className="flex items-baseline justify-between border-t border-line pt-1.5">
                  <span className="text-sm font-bold text-ink">Total mercancía</span>
                  <span className="display-s tabular-nums text-ink">
                    ${netMerchandiseCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-mute">Envío (Pagando en línea)</span>
                <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-bold text-[#047857]">
                  Envío gratis ($0 COP)
                </span>
              </div>
              <div className="rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-3.5 py-2.5 text-xs text-emerald-950">
                Envío gratis pagando en línea. En contraentrega pagas el envío hoy y los productos al recibir.
              </div>
              {cart.checkoutUrl ? (
                <Link
                  id="cart-checkout"
                  href={cart.checkoutUrl}
                  onClick={close}
                  className="btn btn-primary w-full"
                >
                  Finalizar compra
                </Link>
              ) : (
                <Link
                  id="cart-checkout"
                  href="/checkout"
                  onClick={close}
                  className="btn btn-primary w-full"
                >
                  Finalizar compra
                </Link>
              )}
              <button onClick={close} className="btn btn-secondary w-full">
                Seguir comprando
              </button>
            </footer>
          </>
        )}
      </div>

      {/* Ventana Flotante de Marketing con Temporizador Regresivo de Descuento (Modo Carrito Olvidado y Modo Bono Exclusivo VIDECOL5) */}
      {hasMounted && showFloatingReminder && !isOpen && !isCheckoutOrAdmin && (
        <div
          role="region"
          aria-label="Ventana flotante de descuento por tiempo limitado y recordatorio de carrito"
          className="pointer-events-auto fixed bottom-4 left-3 right-16 z-[55] max-w-sm rounded-2xl border-2 border-[#047857] bg-white p-4 text-ink shadow-2xl sm:bottom-5 sm:left-5 sm:right-auto"
        >
          {/* Barra Superior de Urgencia con Contador Regresivo en Vivo */}
          <div className="mb-2.5 rounded-xl bg-emerald-950 px-3 py-1.5 text-white">
            <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold">
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <span>⏱</span>
                <span>TIEMPO DE DESCUENTO ACTIVO</span>
              </span>
              <span className="rounded bg-[#047857] px-2 py-0.5 font-mono text-xs font-black tracking-wider text-white">
                {formattedCountdown}
              </span>
            </div>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/15">
              <div
                style={{ width: `${countdownProgressPct}%` }}
                className="h-full rounded-full bg-emerald-400 transition-all duration-1000"
              />
            </div>
          </div>

          {cart.lines.length > 0 ? (
            <div className="flex items-start gap-3">
              {cart.lines[0]?.merchandise.image && (
                <div className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-[#047857]/20 bg-[#ECFDF5]">
                  <Image
                    src={cart.lines[0].merchandise.image.url}
                    alt={cart.lines[0].merchandise.product.title}
                    fill
                    sizes="48px"
                    className="object-contain p-1"
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#047857] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    🛒 ¿Olvidaste tu carrito? ({cart.totalQuantity})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowFloatingReminder(false);
                      setDismissedFloating(true);
                      try {
                        window.sessionStorage.setItem("videcol_cart_toast_dismissed", "1");
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    aria-label="Minimizar ventana flotante"
                    className="rounded-full p-1 text-mute hover:bg-[#ECFDF5] hover:text-[#047857]"
                  >
                    <CloseIcon size={14} />
                  </button>
                </div>
                <p className="mt-1 truncate text-xs font-bold text-ink">
                  {cart.lines[0]?.merchandise.product.title}
                </p>
                {videcol5DiscountCop > 0 ? (
                  <p className="mt-0.5 text-[11px] font-semibold text-[#047857]">
                    ✓ Bono VIDECOL5 activo (-${videcol5DiscountCop.toLocaleString("es-CO")} COP) · Total:{" "}
                    <strong>${netMerchandiseCop.toLocaleString("es-CO")} COP</strong> + Envío gratis online
                  </p>
                ) : eligibleSubtotalForVidecol5 > 0 ? (
                  <p className="mt-0.5 text-[11px] font-semibold text-[#047857]">
                    🎁 ¡Tu bono <strong>VIDECOL5</strong> (-${Math.round(eligibleSubtotalForVidecol5 * 0.05).toLocaleString("es-CO")} COP) vence en {formattedCountdown}!
                  </p>
                ) : (
                  <p className="mt-0.5 text-[11px] text-mute">
                    Subtotal: <strong className="text-ink">{formatMoney(cart.cost.subtotalAmount)}</strong> · Envío gratis online
                  </p>
                )}
                <div className="mt-2.5 flex items-center gap-2">
                  <Link
                    href="/checkout"
                    onClick={() => {
                      if (eligibleSubtotalForVidecol5 > 0) {
                        try {
                          window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
                          window.dispatchEvent(
                            new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }),
                          );
                          setActiveCouponCode("VIDECOL5");
                        } catch {
                          // Ignore storage error
                        }
                      }
                    }}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-[#047857] px-3 text-xs font-extrabold text-white transition-colors hover:bg-[#065F46]"
                  >
                    <span>
                      {eligibleSubtotalForVidecol5 > 0
                        ? videcol5DiscountCop > 0
                          ? `Pagar con Bono (${formattedCountdown})`
                          : `🎟️ Aplicar Bono y Pagar`
                        : "Finalizar Compra"}
                    </span>
                    <ArrowRight size={12} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setShowFloatingReminder(false);
                      open();
                    }}
                    className="inline-flex h-9 items-center justify-center rounded-xl border border-[#047857] bg-[#ECFDF5] px-3 text-xs font-bold text-[#047857] hover:bg-[#D1FAE5]"
                  >
                    Ver carrito
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#047857] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                  🎁 Bono Exclusivo Geyser Euro 61005 (-5%)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowFloatingReminder(false);
                    setDismissedFloating(true);
                    try {
                      window.sessionStorage.setItem("videcol_cart_toast_dismissed", "1");
                    } catch {
                      // Ignore storage error
                    }
                  }}
                  aria-label="Minimizar ventana de bono"
                  className="rounded-full p-1 text-mute hover:bg-[#ECFDF5] hover:text-[#047857]"
                >
                  <CloseIcon size={14} />
                </button>
              </div>

              <p className="mt-1.5 text-xs font-extrabold text-ink sm:text-sm">
                {activeCouponCode === "VIDECOL5"
                  ? `✓ ¡Bono VIDECOL5 reservado por ${formattedCountdown}! Filtro a $303.999 COP`
                  : `¡Descuento reservado por ${formattedCountdown}! Ahorra -$16.000 COP en tu Geyser Euro`}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-mute">
                Dejé de subir botellones: lleva el kit <strong>Geyser Euro 61005 + Cartucho Aragon 30050</strong> (3.000 L) de{" "}
                <span className="line-through">$319.999</span> a{" "}
                <strong className="text-[#047857]">$303.999 COP</strong> con el bono{" "}
                <strong className="font-mono text-ink">VIDECOL5</strong> + 🚚{" "}
                <strong>Envío GRATIS</strong> en línea.
              </p>

              <div className="mt-2.5 flex items-center gap-1.5">
                <input
                  type="text"
                  value={floatingCouponInput}
                  onChange={(e) => setFloatingCouponInput(e.target.value.toUpperCase())}
                  aria-label="Código de bono promocional"
                  className="h-9 w-28 rounded-xl border border-dashed border-[#047857] bg-[#ECFDF5]/60 px-2.5 text-center font-mono text-xs font-black uppercase text-[#047857] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    try {
                      window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
                      window.dispatchEvent(
                        new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }),
                      );
                      setActiveCouponCode("VIDECOL5");
                      setFloatingCouponInput("VIDECOL5");
                    } catch {
                      // Ignore storage error
                    }
                  }}
                  className="h-9 flex-1 rounded-xl border border-[#047857] bg-[#ECFDF5] px-2.5 text-[11px] font-extrabold text-[#047857] hover:bg-[#D1FAE5]"
                >
                  {activeCouponCode === "VIDECOL5"
                    ? "✓ Bono Aplicado (-$16.000)"
                    : "Activar Bono -5%"}
                </button>
              </div>

              <button
                type="button"
                disabled={addingPromoFilter}
                onClick={async () => {
                  try {
                    window.sessionStorage.setItem("videcol_active_coupon_v1", "VIDECOL5");
                    window.dispatchEvent(
                      new CustomEvent("videcol-coupon-change", { detail: "VIDECOL5" }),
                    );
                    setActiveCouponCode("VIDECOL5");
                  } catch {
                    // Ignore storage error
                  }
                  setAddingPromoFilter(true);
                  const ok = await addItem("var-fil-001-ind", 1);
                  setAddingPromoFilter(false);
                  if (ok) {
                    setShowFloatingReminder(false);
                    open();
                  }
                }}
                className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[#047857] px-3 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-[#065F46] disabled:opacity-50"
              >
                <span>
                  {addingPromoFilter
                    ? "Aplicando bono y agregando…"
                    : "🎟️ Aprovechar Bono y Llevar Filtro ($303.999)"}
                </span>
                <ArrowRight size={12} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Píldora Flotante Minimizada (Esquina inferior izquierda) con Reloj de Descuento en Vivo */}
      {hasMounted && !showFloatingReminder && !isOpen && !isCheckoutOrAdmin && (
        <button
          type="button"
          onClick={() => {
            setDismissedFloating(false);
            setShowFloatingReminder(true);
          }}
          className="pointer-events-auto fixed bottom-4 left-3 z-[55] inline-flex items-center gap-2 rounded-full border-2 border-[#047857] bg-white px-3.5 py-2 text-xs font-extrabold text-[#047857] shadow-lg transition-transform hover:scale-105 sm:bottom-5 sm:left-5"
        >
          {cart.lines.length > 0 ? (
            <>
              <span>🛒 ¿Olvidaste tu carrito? ({cart.totalQuantity})</span>
              <span className="rounded-full bg-emerald-950 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                ⏱ {formattedCountdown}
              </span>
            </>
          ) : (
            <>
              <span>🎟️ Bono Filtro -$16.000</span>
              <span className="rounded-full bg-emerald-950 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                ⏱ {formattedCountdown}
              </span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
