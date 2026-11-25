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
  // Reloj regresivo de oferta de 3 días (259.200 segundos) con reinicio automático al llegar a 00:00:00:00
  const THREE_DAYS_SECONDS = 3 * 24 * 60 * 60;
  const [countdownSeconds, setCountdownSeconds] = useState<number>(THREE_DAYS_SECONDS);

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

  // Temporizador regresivo en vivo de 3 DÍAS (con auto-reinicio infinito al llegar a 0) como centro de marketing
  useEffect(() => {
    if (!hasMounted) return;
    const PROMO_DURATION_SEC = 3 * 24 * 60 * 60;
    const STORAGE_KEY = "videcol_3day_offer_deadline_v2";

    const getRemainingSeconds = () => {
      try {
        const now = Date.now();
        const raw = window.localStorage.getItem(STORAGE_KEY);
        let deadline = raw ? Number(raw) : 0;
        if (!deadline || Number.isNaN(deadline) || deadline <= now || deadline - now > PROMO_DURATION_SEC * 1000) {
          deadline = now + PROMO_DURATION_SEC * 1000;
          window.localStorage.setItem(STORAGE_KEY, String(deadline));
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

  const countdownDays = String(Math.floor(countdownSeconds / 86400)).padStart(2, "0");
  const countdownHours = String(Math.floor((countdownSeconds % 86400) / 3600)).padStart(2, "0");
  const countdownMinutes = String(Math.floor((countdownSeconds % 3600) / 60)).padStart(2, "0");
  const countdownSecs = String(countdownSeconds % 60).padStart(2, "0");
  const formattedCountdown = `${countdownDays}:${countdownHours}:${countdownMinutes}:${countdownSecs}`;
  const countdownProgressPct = Math.min(
    100,
    Math.max(12, Math.round((countdownSeconds / THREE_DAYS_SECONDS) * 100)),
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
                <p className="font-bold text-[#047857]">
                  🛡️ Compra 100 % Protegida: 1 Mes para Devolución + 1 Año Garantía de Fabricante
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-900">
                  Envío gratis pagando en línea. Si el producto no te convence o no se adapta a tu grifo, tienes 30 días para devolverlo.
                </p>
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

      {/* ANUNCIO FLOTANTE DE OFERTA 3 DÍAS (CENTRO DE MARKETING CON RELOJ DIGITAL 00:00:00:00 AUTO-REINICIABLE) */}
      {hasMounted && showFloatingReminder && !isOpen && !isCheckoutOrAdmin && (
        <div
          role="region"
          aria-label="Anuncio de oferta especial de 3 días con contador regresivo"
          className="pointer-events-auto fixed bottom-4 left-3 right-16 z-[55] max-w-[24rem] overflow-hidden rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-emerald-950 via-[#042f2e] to-slate-950 p-4 text-white shadow-[0_20px_60px_-10px_rgba(4,120,87,0.65)] sm:bottom-5 sm:left-5 sm:right-auto"
        >
          {/* Cabecera Llamativa de Oferta Relámpago 3 Días */}
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 to-amber-300 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-slate-950 shadow-xs">
              <span>🔥</span>
              <span>OFERTA ESPECIAL 3 DÍAS · -5% EXTRA</span>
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
              aria-label="Minimizar anuncio de oferta"
              className="rounded-full bg-white/10 p-1.5 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
            >
              <CloseIcon size={14} />
            </button>
          </div>

          {/* Marcador Digital Central 00 : 00 : 00 : 00 (DÍAS : HORAS : MIN : SEG) */}
          <div className="mt-3 rounded-2xl border border-emerald-400/30 bg-black/45 p-3 text-center shadow-inner">
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
              ⏱ LA OFERTA TERMINA Y SE REINICIA EN:
            </p>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {[
                { val: countdownDays, label: "DÍAS" },
                { val: countdownHours, label: "HORAS" },
                { val: countdownMinutes, label: "MIN" },
                { val: countdownSecs, label: "SEG" },
              ].map((unit, idx) => (
                <div
                  key={unit.label}
                  className="relative flex flex-col items-center justify-center rounded-xl border border-amber-400/40 bg-gradient-to-b from-slate-900 to-slate-950 py-1.5 shadow-sm"
                >
                  <span className="font-mono text-lg font-black leading-none tracking-tight text-white sm:text-xl">
                    {unit.val}
                  </span>
                  <span className="mt-1 text-[9px] font-extrabold tracking-widest text-amber-300">
                    {unit.label}
                  </span>
                  {idx < 3 && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -right-1.5 top-1.5 font-mono text-sm font-black text-amber-400"
                    >
                      :
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                style={{ width: `${countdownProgressPct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-emerald-400 to-emerald-300 transition-all duration-1000"
              />
            </div>
          </div>

          {cart.lines.length > 0 ? (
            <div className="mt-3 space-y-2.5">
              <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 p-2.5">
                {cart.lines[0]?.merchandise.image && (
                  <div className="relative size-11 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-white">
                    <Image
                      src={cart.lines[0].merchandise.image.url}
                      alt={cart.lines[0].merchandise.product.title}
                      fill
                      sizes="44px"
                      className="object-contain p-1"
                    />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                    🛒 Tienes {cart.totalQuantity} {cart.totalQuantity === 1 ? "producto" : "productos"} en tu carrito
                  </span>
                  <p className="truncate text-xs font-bold text-white">
                    {cart.lines[0]?.merchandise.product.title}
                  </p>
                  {videcol5DiscountCop > 0 ? (
                    <p className="text-[11px] font-bold text-emerald-300">
                      ✓ Bono VIDECOL5 (-${videcol5DiscountCop.toLocaleString("es-CO")} COP) · Total:{" "}
                      <strong className="text-amber-300">${netMerchandiseCop.toLocaleString("es-CO")} COP</strong>
                    </p>
                  ) : eligibleSubtotalForVidecol5 > 0 ? (
                    <p className="text-[11px] font-bold text-emerald-300">
                      🎁 Activa <strong>VIDECOL5</strong> y ahorra -${Math.round(eligibleSubtotalForVidecol5 * 0.05).toLocaleString("es-CO")} COP hoy
                    </p>
                  ) : (
                    <p className="text-[11px] text-white/80">
                      Subtotal: <strong className="text-amber-300">{formatMoney(cart.cost.subtotalAmount)}</strong> · Envío gratis online
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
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
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 px-3 text-xs font-black uppercase tracking-wide text-slate-950 shadow-md transition-transform hover:scale-[1.01]"
                >
                  <span>
                    {eligibleSubtotalForVidecol5 > 0
                      ? "🎟️ Reclamar Oferta y Pagar"
                      : "Finalizar Compra Ahora"}
                  </span>
                  <ArrowRight size={13} />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setShowFloatingReminder(false);
                    open();
                  }}
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-white/25 bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/20"
                >
                  Ver carrito
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-bold text-white/80">
                    Geyser Euro 61005 + Aragon 30050:
                  </span>
                  <span className="font-mono text-xs text-white/60 line-through">
                    $319.999 COP
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-extrabold text-amber-300">
                    PRECIO OFERTA CON BONO:
                  </span>
                  <span className="font-mono text-lg font-black text-emerald-300">
                    $303.999 COP
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-white/85">
                  Ahorras <strong className="text-amber-300">-$16.000 COP</strong> adicionales con el código{" "}
                  <strong className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-amber-300">
                    VIDECOL5
                  </strong>{" "}
                  + 🚚 <strong>Envío GRATIS</strong> pagando en línea.
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={floatingCouponInput}
                  onChange={(e) => setFloatingCouponInput(e.target.value.toUpperCase())}
                  aria-label="Código de bono promocional"
                  className="h-9 w-28 rounded-xl border border-dashed border-amber-400 bg-black/40 px-2.5 text-center font-mono text-xs font-black uppercase text-amber-300 focus:outline-none"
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
                  className="h-9 flex-1 rounded-xl border border-emerald-400/50 bg-emerald-900/60 px-2.5 text-[11px] font-extrabold text-emerald-200 hover:bg-emerald-800"
                >
                  {activeCouponCode === "VIDECOL5"
                    ? "✓ Bono VIDECOL5 Activo"
                    : "Aplicar Código -5%"}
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
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 px-3 text-xs font-black uppercase tracking-wide text-slate-950 shadow-md transition-transform hover:scale-[1.01] disabled:opacity-50"
              >
                <span>
                  {addingPromoFilter
                    ? "Aplicando oferta…"
                    : "🔥 Reclamar Oferta ($303.999 COP)"}
                </span>
                <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Píldora Flotante Minimizada (Esquina inferior izquierda) Estilo Centro de Marketing con Reloj 00:00:00:00 */}
      {hasMounted && !showFloatingReminder && !isOpen && !isCheckoutOrAdmin && (
        <button
          type="button"
          onClick={() => {
            setDismissedFloating(false);
            setShowFloatingReminder(true);
          }}
          className="pointer-events-auto fixed bottom-4 left-3 z-[55] inline-flex items-center gap-2 rounded-full border-2 border-amber-400 bg-emerald-950 px-3.5 py-2 text-xs font-black text-white shadow-[0_12px_30px_-6px_rgba(4,120,87,0.7)] transition-transform hover:scale-105 sm:bottom-5 sm:left-5"
        >
          <span className="text-amber-300">
            {cart.lines.length > 0
              ? `🔥 Carrito (${cart.totalQuantity}) · Oferta -$16.000`
              : "🔥 OFERTA -$16.000"}
          </span>
          <span className="rounded-full bg-black/60 px-2.5 py-0.5 font-mono text-[11px] font-black tracking-wider text-emerald-300 ring-1 ring-amber-400/40">
            {formattedCountdown}
          </span>
        </button>
      )}
    </div>
  );
}
