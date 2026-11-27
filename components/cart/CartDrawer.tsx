"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { sendCartReminderEmailNowAction } from "@/app/actions/commerce";
import { useCart } from "./CartProvider";
import { ArrowRight, CheckIcon, CloseIcon, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { cn, formatMoney } from "@/lib/utils";
import { site } from "@/lib/utils/site";

/**
 * Carrito lateral deslizable + Ventana Flotante de Oferta Especial 3 Días,
 * Código de Descuento (SAMBAPET10) y Recordatorio de Carrito Olvidado de SAMBA PET.
 */
export function CartDrawer() {
  const pathname = usePathname();
  const { cart, isOpen, open, close, addItem, updateItem, removeItem, isPending, error } =
    useCart();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const [hasMounted, setHasMounted] = useState(false);
  const [showFloatingReminder, setShowFloatingReminder] = useState(false);
  const [activeCouponCode, setActiveCouponCode] = useState<string>("SAMBAPET10");
  const [floatingCouponInput, setFloatingCouponInput] = useState<string>("SAMBAPET10");
  const [copiedCoupon, setCopiedCoupon] = useState(false);
  const [addingPromoItem, setAddingPromoItem] = useState(false);

  // Reloj regresivo de oferta de 3 días (259.200 segundos) con reinicio automático al llegar a 00:00:00:00
  const THREE_DAYS_SECONDS = 3 * 24 * 60 * 60;
  const [countdownSeconds, setCountdownSeconds] = useState<number>(THREE_DAYS_SECONDS);

  const [reminderEmail, setReminderEmail] = useState("");
  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderSuccess, setReminderSuccess] = useState<string | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);

  const isCheckoutOrAdmin =
    pathname?.startsWith("/checkout") || pathname?.startsWith("/admin");

  const subtotalNumCop = Number(cart.cost.subtotalAmount.amount) || 0;
  const isCouponActive =
    activeCouponCode.trim().toUpperCase() === "SAMBAPET10" ||
    activeCouponCode.trim().toUpperCase() === "SAMBA5";
  const discountRate =
    activeCouponCode.trim().toUpperCase() === "SAMBAPET10" ? 0.1 : 0.05;
  const discountCop = isCouponActive ? Math.round(subtotalNumCop * discountRate) : 0;
  const netMerchandiseCop = Math.max(0, subtotalNumCop - discountCop);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setHasMounted(true);
      try {
        const savedCoupon =
          window.sessionStorage.getItem("sambapet_active_coupon_v1") ||
          window.sessionStorage.getItem("videcol_active_coupon_v1");
        if (savedCoupon) {
          setActiveCouponCode(savedCoupon.toUpperCase());
          setFloatingCouponInput(savedCoupon.toUpperCase());
        } else {
          window.sessionStorage.setItem("sambapet_active_coupon_v1", "SAMBAPET10");
          window.sessionStorage.setItem("videcol_active_coupon_v1", "SAMBAPET10");
        }
        const wasDismissed =
          window.sessionStorage.getItem("sambapet_floating_offer_minimized") === "1";
        const isDesktopViewport = window.innerWidth >= 768;
        if (!wasDismissed && isDesktopViewport) {
          setShowFloatingReminder(true);
        } else {
          setShowFloatingReminder(false);
        }
      } catch {
        // Ignore storage error
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Temporizador regresivo en vivo de 3 DÍAS (con auto-reinicio infinito al llegar a 0)
  useEffect(() => {
    if (!hasMounted) return;
    const PROMO_DURATION_SEC = 3 * 24 * 60 * 60;
    const STORAGE_KEY = "sambapet_3day_offer_deadline_v1";

    const getRemainingSeconds = () => {
      try {
        const now = Date.now();
        const raw = window.localStorage.getItem(STORAGE_KEY);
        let deadline = raw ? Number(raw) : 0;
        if (
          !deadline ||
          Number.isNaN(deadline) ||
          deadline <= now ||
          deadline - now > PROMO_DURATION_SEC * 1000
        ) {
          // Inicia en 02 días : 04 horas : 26 min : 17 seg (188.777s) para máxima tracción visual
          deadline = now + (2 * 86400 + 4 * 3600 + 26 * 60 + 17) * 1000;
          window.localStorage.setItem(STORAGE_KEY, String(deadline));
        }
        return Math.max(1, Math.floor((deadline - now) / 1000));
      } catch {
        return 2 * 86400 + 4 * 3600 + 26 * 60 + 17;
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
    Math.max(14, Math.round((countdownSeconds / THREE_DAYS_SECONDS) * 100)),
  );

  const activateSambaCoupon = (code = "SAMBAPET10") => {
    const clean = code.trim().toUpperCase() || "SAMBAPET10";
    setActiveCouponCode(clean);
    setFloatingCouponInput(clean);
    try {
      window.sessionStorage.setItem("sambapet_active_coupon_v1", clean);
      window.sessionStorage.setItem("videcol_active_coupon_v1", clean);
      window.dispatchEvent(new CustomEvent("videcol-coupon-change", { detail: clean }));
      void navigator.clipboard?.writeText(clean);
      setCopiedCoupon(true);
      window.setTimeout(() => setCopiedCoupon(false), 2000);
    } catch {
      // Ignore storage error
    }
  };

  useEffect(() => {
    if (typeof document === "undefined" || cart.totalQuantity <= 0) return;
    const originalTitle = document.title;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden" && cart.totalQuantity > 0) {
        document.title = `🐾 (${cart.totalQuantity}) Tu carrito en Samba Pet te espera`;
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
          `¡Listo! Guardamos tu selección de Samba Pet y activamos el recordatorio para ${res.customerEmail}.`,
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
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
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
    <>
      <div
        className={cn(
          "fixed inset-0 z-[70] overflow-hidden",
          isOpen ? "pointer-events-auto" : "pointer-events-none",
        )}
        aria-hidden={!isOpen}
      >
      <div
        onClick={close}
        className={cn(
          "absolute inset-0 bg-[#192B46]/55 backdrop-blur-[2px] transition-opacity duration-500",
          isOpen ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Carrito de compras Samba Pet"
        className={cn(
          "absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-[#FFF8F0] text-[#192B46] shadow-2xl transition-transform duration-500 ease-[var(--ease-out-expo)]",
          isOpen ? "translate-x-0" : "translate-x-full",
        )}
      >
        <div className="flex items-center justify-between border-b border-line bg-white px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center overflow-hidden rounded-full border border-line bg-[#FFF8F0] p-0.5">
              <Image
                src={site.logo}
                alt="Samba Pet"
                width={28}
                height={28}
                className="h-full w-full object-contain"
              />
            </span>
            <div>
              <h2 className="display-s text-[#192B46]">Tu Carrito · Samba Pet</h2>
              <p className="text-[11px] font-medium text-[#273447]">
                {cart.totalQuantity}{" "}
                {cart.totalQuantity === 1 ? "artículo seleccionado" : "artículos seleccionados"}
              </p>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            aria-label="Cerrar carrito"
            className="grid size-9 place-items-center rounded-full border border-line bg-[#FFF8F0] text-[#192B46] hover:bg-[#192B46] hover:text-white"
          >
            <CloseIcon />
          </button>
        </div>

        {cart.lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="grid size-16 place-items-center overflow-hidden rounded-full border border-line bg-white p-1.5 shadow-2xs">
              <Image
                src={site.logo}
                alt="Logo Samba Pet"
                width={56}
                height={56}
                className="h-full w-full object-contain"
              />
            </div>
            <h3 className="display-s mt-4 text-[#192B46]">Tu carrito está vacío</h3>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#273447] sm:text-sm">
              Explora nuestras galletas de hígado horneadas, alimento seco balanceado y accesorios dispensadores para tu perro.
            </p>
            <Link
              href="/products"
              onClick={close}
              className="btn btn-primary arrow-link mt-6 w-full"
            >
              Ver productos para perros <ArrowRight />
            </Link>
            <Link
              href="/distribuidores"
              onClick={close}
              className="btn btn-secondary mt-2.5 w-full text-xs"
            >
              Cotizar por volumen (Cajas mayoristas)
            </Link>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
              {error && (
                <div
                  role="alert"
                  className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900"
                >
                  {error}
                </div>
              )}

              <ul className={cn("divide-y divide-line", isPending && "opacity-80")}>
                {cart.lines.map((line) => (
                  <li key={line.id} className="flex gap-3.5 py-4">
                    <Link
                      href={`/products/${line.merchandise.product.handle}`}
                      onClick={close}
                      className="relative aspect-square w-20 shrink-0 overflow-hidden rounded-xl border border-line bg-white"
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
                      <div>
                        <Link
                          href={`/products/${line.merchandise.product.handle}`}
                          onClick={close}
                          className="line-clamp-2 text-xs font-bold leading-snug text-[#192B46] hover:text-[#B94417] sm:text-sm"
                        >
                          {line.merchandise.product.title}
                        </Link>
                        <p className="mt-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-[#B94417]">
                          Presentación: {line.merchandise.title}
                        </p>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center rounded-full border border-line bg-white">
                          <button
                            type="button"
                            onClick={() => updateItem(line.id, line.quantity - 1)}
                            className="grid size-7 place-items-center rounded-full text-[#192B46] hover:bg-[#FFF8F0]"
                            aria-label={`Disminuir cantidad de ${line.merchandise.product.title}`}
                          >
                            <MinusIcon />
                          </button>
                          <span className="w-7 text-center font-mono text-xs font-bold tabular-nums text-[#192B46]">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateItem(line.id, line.quantity + 1)}
                            className="grid size-7 place-items-center rounded-full text-[#192B46] hover:bg-[#FFF8F0]"
                            aria-label={`Aumentar cantidad de ${line.merchandise.product.title}`}
                          >
                            <PlusIcon />
                          </button>
                        </div>

                        <div className="text-right">
                          <span className="block font-mono text-xs font-extrabold tabular-nums text-[#192B46] sm:text-sm">
                            {formatMoney(line.cost.totalAmount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeItem(line.id)}
                            className="text-[11px] font-medium text-[#273447] underline hover:text-[#B94417]"
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Guardar carrito y enviarme recordatorio (Samba Pet) */}
              <form
                onSubmit={handleSendReminderEmail}
                className="mt-4 rounded-2xl border border-line bg-white p-3.5 text-xs"
              >
                <p className="font-bold text-[#192B46]">
                  📩 ¿Quieres guardar tu carrito de Samba Pet en tu correo?
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="email"
                    required
                    value={reminderEmail}
                    onChange={(e) => setReminderEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    aria-label="Correo para guardar carrito"
                    className="min-w-0 flex-1 rounded-xl border border-line bg-[#FFF8F0] px-3 py-2 text-xs text-[#192B46] focus:border-[#B94417] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingReminder}
                    className="rounded-xl bg-[#192B46] px-3 py-2 text-xs font-bold text-white hover:bg-[#273447]"
                  >
                    {sendingReminder ? "..." : "Guardar"}
                  </button>
                </div>
                {reminderSuccess && (
                  <p className="mt-1.5 text-[11px] font-semibold text-emerald-800">
                    {reminderSuccess}
                  </p>
                )}
                {reminderError && (
                  <p className="mt-1.5 text-[11px] font-semibold text-red-700">
                    {reminderError}
                  </p>
                )}
              </form>
            </div>

            {/* Resumen de Presentación, Bono Activo, Flete y Total antes de Pagar */}
            <div className="border-t border-line bg-white p-5 sm:p-6">
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-[#273447]">
                  <span>Subtotal ({cart.totalQuantity} artículos):</span>
                  <strong className="font-mono text-[#192B46]">
                    ${subtotalNumCop.toLocaleString("es-CO")} COP
                  </strong>
                </div>
                {discountCop > 0 && (
                  <div className="flex items-center justify-between font-bold text-emerald-800">
                    <span>Descuento código ({activeCouponCode} -10%):</span>
                    <span className="font-mono">
                      -${discountCop.toLocaleString("es-CO")} COP
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-[#273447]">
                  <span>Flete / Envío (Pagando en línea):</span>
                  <strong className="font-semibold text-emerald-800">
                    Envío Gratis ($0 COP)
                  </strong>
                </div>
                <div className="flex items-center justify-between border-t border-line pt-2 text-sm font-bold text-[#192B46]">
                  <span>Total estimado a pagar:</span>
                  <span className="font-mono text-base text-[#B94417]">
                    ${netMerchandiseCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2">
                <Link
                  href="/checkout"
                  onClick={close}
                  className="btn btn-primary arrow-link w-full"
                >
                  Ir a pagar (${netMerchandiseCop.toLocaleString("es-CO")} COP) <ArrowRight />
                </Link>
                <Link
                  href="/cart"
                  onClick={close}
                  className="btn btn-secondary min-h-10 w-full text-xs"
                >
                  Ver resumen completo del carrito
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
      </div>

      {/* =====================================================================
          VENTANA FLOTANTE DE OFERTA ESPECIAL 3 DÍAS + CÓDIGO + CARRITO OLVIDADO
          (Esquina inferior izquierda · Reloj Digital DÍAS : HORAS : MIN : SEG)
         ===================================================================== */}
      {hasMounted && showFloatingReminder && !isOpen && !isCheckoutOrAdmin && (
        <div
          role="region"
          data-testid="floating-3day-offer-window"
          aria-label="Ventana flotante de oferta especial 3 días, código de descuento y recordatorio de carrito"
          className="pointer-events-auto fixed bottom-4 left-3 right-3 z-[55] max-w-[calc(100vw-24px)] overflow-hidden rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-[#07261f] via-[#071f24] to-[#0b1320] p-4 text-white shadow-[0_22px_60px_-10px_rgba(4,47,46,0.85)] sm:bottom-5 sm:left-5 sm:right-auto sm:max-w-[24.5rem]"
        >
          {/* Cabecera Llamativa de Oferta Especial 3 Días */}
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 to-amber-300 px-3.5 py-1 text-[11px] font-black uppercase tracking-wider text-slate-950 shadow-xs">
              <span>🔥</span>
              <span>OFERTA ESPECIAL 3 DÍAS · -10% EXTRA</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setShowFloatingReminder(false);
                try {
                  window.sessionStorage.setItem("sambapet_floating_offer_minimized", "1");
                } catch {
                  // Ignore storage error
                }
              }}
              aria-label="Minimizar ventana de oferta"
              className="grid size-7 place-items-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
            >
              <CloseIcon size={14} />
            </button>
          </div>

          {/* Marcador Digital Central 02 : 04 : 26 : 17 (DÍAS : HORAS : MIN : SEG) */}
          <div className="mt-3 rounded-2xl border border-emerald-400/25 bg-black/40 p-3 text-center shadow-inner">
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
                  className="relative flex flex-col items-center justify-center rounded-xl border border-amber-400/35 bg-gradient-to-b from-slate-900 to-slate-950 py-2 shadow-sm"
                >
                  <span className="font-mono text-xl font-black leading-none tracking-tight text-white sm:text-2xl">
                    {unit.val}
                  </span>
                  <span className="mt-1 text-[9px] font-extrabold tracking-widest text-amber-300">
                    {unit.label}
                  </span>
                  {idx < 3 && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -right-1.5 top-2 font-mono text-sm font-black text-amber-400"
                    >
                      :
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                style={{ width: `${countdownProgressPct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-emerald-400 to-emerald-300 transition-all duration-1000"
              />
            </div>
          </div>

          {/* Caja de Código Promocional Copiable (SAMBAPET10) */}
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-black/35 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/80">
                🎟️ CÓDIGO:
              </span>
              <input
                type="text"
                value={floatingCouponInput}
                onChange={(e) => setFloatingCouponInput(e.target.value.toUpperCase())}
                aria-label="Código promocional Samba Pet"
                className="w-28 rounded-lg border border-dashed border-amber-400 bg-slate-950/80 px-2 py-0.5 text-center font-mono text-xs font-black uppercase text-amber-300 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => activateSambaCoupon(floatingCouponInput || "SAMBAPET10")}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-900/60 px-2.5 py-1 text-[11px] font-extrabold text-emerald-200 transition-colors hover:bg-emerald-800"
            >
              {copiedCoupon ? (
                <>
                  <CheckIcon size={12} />
                  <span>¡Código Activo!</span>
                </>
              ) : isCouponActive ? (
                <span>✓ Bono -10% Activo</span>
              ) : (
                <span>Aplicar Código</span>
              )}
            </button>
          </div>

          {/* Tarjeta de Carrito Olvidado / Producto en Carrito */}
          {cart.lines.length > 0 ? (
            <div className="mt-2.5 space-y-2.5">
              <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-2.5">
                <div className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-white">
                  <Image
                    src={
                      cart.lines[0]?.merchandise.image?.url ||
                      "/images/products/liver-biscuits-1.webp"
                    }
                    alt={cart.lines[0]?.merchandise.product.title || "Producto Samba Pet"}
                    fill
                    sizes="48px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                    🛒 TIENES {cart.totalQuantity}{" "}
                    {cart.totalQuantity === 1 ? "PRODUCTO" : "PRODUCTOS"} EN TU CARRITO
                  </span>
                  <p className="truncate text-xs font-bold text-white">
                    {cart.lines[0]?.merchandise.product.title}
                  </p>
                  <p className="text-[11px] text-white/85">
                    Subtotal:{" "}
                    <strong className="text-amber-300">
                      ${netMerchandiseCop.toLocaleString("es-CO")} COP
                    </strong>{" "}
                    · Envío gratis online
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href="/checkout"
                  onClick={() => activateSambaCoupon(floatingCouponInput || "SAMBAPET10")}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 px-3.5 text-xs font-black uppercase tracking-wide text-slate-950 shadow-md transition-transform hover:scale-[1.01]"
                >
                  <span>FINALIZAR COMPRA AHORA</span>
                  <ArrowRight size={14} />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setShowFloatingReminder(false);
                    open();
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-white/25 bg-white/10 px-3.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
                >
                  Ver carrito
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2.5 space-y-2.5">
              <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-2.5">
                <div className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-white">
                  <Image
                    src="/images/products/liver-biscuits-1.webp"
                    alt="Galletas de Hígado Horneadas Samba Pet"
                    fill
                    sizes="48px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                    🛒 RECLAMA TU DESCUENTO EN SAMBA PET
                  </span>
                  <p className="truncate text-xs font-bold text-white">
                    Galletas de Hígado Horneadas · Samba Pet
                  </p>
                  <p className="text-[11px] text-white/85">
                    Con código <strong className="text-amber-300">SAMBAPET10</strong>:{" "}
                    <strong className="text-emerald-300">$22.410 COP</strong> · Envío gratis online
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={addingPromoItem}
                  onClick={async () => {
                    activateSambaCoupon("SAMBAPET10");
                    setAddingPromoItem(true);
                    const ok = await addItem("var-fil-001-ind", 1);
                    setAddingPromoItem(false);
                    if (ok) {
                      setShowFloatingReminder(false);
                      open();
                    }
                  }}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 px-3.5 text-xs font-black uppercase tracking-wide text-slate-950 shadow-md transition-transform hover:scale-[1.01] disabled:opacity-50"
                >
                  <span>
                    {addingPromoItem
                      ? "APLICANDO OFERTA…"
                      : "FINALIZAR COMPRA AHORA"}
                  </span>
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowFloatingReminder(false);
                    open();
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-white/25 bg-white/10 px-3.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
                >
                  Ver carrito
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Píldora Flotante Minimizada (Esquina inferior izquierda) con Reloj 00:00:00:00 */}
      {hasMounted && !showFloatingReminder && !isOpen && !isCheckoutOrAdmin && (
        <button
          type="button"
          data-testid="floating-3day-offer-pill"
          onClick={() => {
            setShowFloatingReminder(true);
            try {
              window.sessionStorage.removeItem("sambapet_floating_offer_minimized");
            } catch {
              // Ignore
            }
          }}
          className="pointer-events-auto fixed bottom-4 left-3 z-[55] inline-flex items-center gap-2 rounded-full border-2 border-amber-400 bg-[#07261f] px-3.5 py-2 text-xs font-black text-white shadow-[0_12px_30px_-6px_rgba(4,47,46,0.8)] transition-transform hover:scale-105 sm:bottom-5 sm:left-5"
        >
          <span className="text-amber-300">
            {cart.lines.length > 0
              ? `🔥 Carrito (${cart.totalQuantity}) · Oferta -10%`
              : "🔥 Oferta -10% · SAMBAPET10"}
          </span>
          <span className="rounded-full bg-black/60 px-2.5 py-0.5 font-mono text-[11px] font-black tracking-wider text-emerald-300 ring-1 ring-amber-400/40">
            {formattedCountdown}
          </span>
        </button>
      )}
    </>
  );
}
