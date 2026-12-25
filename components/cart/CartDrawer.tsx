"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SAMBAPET_CONSENT_KEY } from "@/components/layout/ShopifyAnalytics";
import { ArrowRight, CloseIcon, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import {
  calculateSambaPetBonusPrice,
  cn,
  formatCop,
  getSambaPetPromoCycleState,
} from "@/lib/utils";
import { site } from "@/lib/utils/site";
import { useCart } from "./CartProvider";

/**
 * SAMBA PET — Carrito Lateral Estable y Despejado + Píldora del Ciclo Promocional Rotativo (7d Activo / 1d Pausa):
 * - Footer despejado verticalmente: muestra subtotal/descuento, flete y un único botón "Continuar al pago · $Total".
 * - Espacio amplio para productos, botones (-/+) >= 32px y botón "Eliminar" sin error React #441.
 * - `inert` y `pointer-events-none` estrictos cuando el carrito está cerrado.
 * - Preserva siempre el SKU en los enlaces de productos (`/products/handle?sku=SKU`).
 * - Sincroniza al peso exacto el precio con bono `-5 %` de la campaña activa de Samba Pet.
 */
export function CartDrawer() {
  const pathname = usePathname();
  const { cart, isOpen, open, close, updateItem, removeItem, isPending, error } =
    useCart();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const [hasMounted, setHasMounted] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [sessionCoupon, setSessionCoupon] = useState<string | null>(null);
  const [cookieBannerVisible, setCookieBannerVisible] = useState(false);

  const promoCycle = getSambaPetPromoCycleState(nowMs);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setHasMounted(true);
      try {
        const currentCycle = getSambaPetPromoCycleState(Date.now());
        const saved = window.sessionStorage.getItem("sambapet_active_coupon_v1");
        if (saved) {
          setSessionCoupon(saved.trim().toUpperCase());
        } else if (currentCycle.isActive) {
          window.sessionStorage.setItem(
            "sambapet_active_coupon_v1",
            currentCycle.campaign.code,
          );
          setSessionCoupon(currentCycle.campaign.code);
        }
        const consentVal = window.localStorage.getItem(SAMBAPET_CONSENT_KEY);
        setCookieBannerVisible(consentVal !== "granted" && consentVal !== "denied");
      } catch {
        // Ignore storage error
      }
    });

    const onCouponChange = (ev: Event) => {
      const custom = ev as CustomEvent<string>;
      setSessionCoupon(custom.detail ? custom.detail.trim().toUpperCase() : null);
    };
    const onConsentChange = () => {
      try {
        const consentVal = window.localStorage.getItem(SAMBAPET_CONSENT_KEY);
        setCookieBannerVisible(consentVal !== "granted" && consentVal !== "denied");
      } catch {
        setCookieBannerVisible(false);
      }
    };

    window.addEventListener("sambapet-coupon-change", onCouponChange);
    window.addEventListener("sambapet-consent-change", onConsentChange);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("sambapet-coupon-change", onCouponChange);
      window.removeEventListener("sambapet-consent-change", onConsentChange);
    };
  }, []);

  useEffect(() => {
    if (!hasMounted) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [hasMounted]);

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

  // Compute exact-peso line prices and totals matching ProductCard, PDP, and Checkout
  const lineBreakdowns = cart.lines.map((line) => {
    const unitBaseCop = Number(line.merchandise.price.amount) || 0;
    const lineBaseCop = unitBaseCop * line.quantity;
    const bonus = calculateSambaPetBonusPrice({
      basePriceCop: unitBaseCop,
      sku: line.merchandise.sku,
      variantTitle: line.merchandise.title,
      unitsPerPack: line.merchandise.unitsPerPack,
      couponCode: sessionCoupon,
      nowMs,
    });
    const lineFinalCop = bonus.finalPriceCop * line.quantity;
    const lineDiscountCop = Math.max(0, lineBaseCop - lineFinalCop);
    const skuHref = line.merchandise.sku
      ? `/products/${line.merchandise.product.handle}?sku=${encodeURIComponent(line.merchandise.sku)}`
      : `/products/${line.merchandise.product.handle}`;

    return {
      line,
      unitBaseCop,
      lineBaseCop,
      lineFinalCop,
      lineDiscountCop,
      bonus,
      skuHref,
    };
  });

  const subtotalCop = lineBreakdowns.reduce((s, b) => s + b.lineBaseCop, 0);
  const totalDiscountCop = lineBreakdowns.reduce((s, b) => s + b.lineDiscountCop, 0);
  const finalTotalCop = Math.max(0, subtotalCop - totalDiscountCop);
  const activeAppliedCode =
    lineBreakdowns.find((b) => b.bonus.eligible)?.bonus.appliedCode ??
    (promoCycle.isActive ? promoCycle.campaign.code : null);

  const isCheckoutOrAdmin =
    pathname?.startsWith("/checkout") || pathname?.startsWith("/admin");
  const hasMobileStickyBar = Boolean(
    pathname?.startsWith("/products/") && pathname !== "/products",
  );

  return (
    <>
      <div
        inert={!isOpen}
        aria-hidden={!isOpen}
        className={cn(
          "fixed inset-0 z-[70] overflow-hidden",
          isOpen ? "pointer-events-auto" : "pointer-events-none",
        )}
      >
        <div
          onClick={close}
          className={cn(
            "absolute inset-0 bg-[#192B46]/55 backdrop-blur-[2px] transition-opacity duration-300",
            isOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
          )}
        />
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label="Carrito de compras Samba Pet"
          className={cn(
            "absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-[#FFF8F0] text-[#192B46] shadow-2xl transition-transform duration-300 ease-[var(--ease-out-expo)]",
            isOpen
              ? "pointer-events-auto translate-x-0"
              : "pointer-events-none translate-x-full",
          )}
        >
          {/* Header compacto del Carrito */}
          <div className="flex shrink-0 items-center justify-between border-b border-line bg-white px-4 py-3.5 sm:px-5">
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
                  {cart.totalQuantity === 1 ? "artículo" : "artículos"}
                  {promoCycle.isActive && activeAppliedCode
                    ? ` · Bono ${activeAppliedCode} (-5%)`
                    : ""}
                </p>
              </div>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={close}
              aria-label="Cerrar carrito"
              className="grid size-9 place-items-center rounded-full border border-line bg-[#FFF8F0] text-[#192B46] transition-colors hover:bg-[#192B46] hover:text-white"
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
                Explora nuestros snacks 100 % naturales libres de carnaza, galletas de hígado horneadas y alimento seco balanceado.
              </p>
              <Link
                href="/products"
                onClick={close}
                className="btn btn-primary arrow-link mt-6 w-full"
              >
                Ver productos para perros <ArrowRight />
              </Link>
            </div>
          ) : (
            <>
              {/* Lista Amplia y Despejada de Productos */}
              <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
                {error && (
                  <div
                    role="alert"
                    className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900"
                  >
                    {error}
                  </div>
                )}

                <ul className={cn("divide-y divide-line", isPending && "opacity-90")}>
                  {lineBreakdowns.map(
                    ({
                      line,
                      lineBaseCop,
                      lineFinalCop,
                      bonus,
                      skuHref,
                    }) => (
                      <li key={line.id} className="flex gap-3.5 py-4">
                        <Link
                          href={skuHref}
                          onClick={close}
                          className="relative aspect-square size-20 shrink-0 overflow-hidden rounded-xl border border-line bg-[#FFF8F0] p-1"
                        >
                          {line.merchandise.image && (
                            <Image
                              src={line.merchandise.image.url}
                              alt={
                                line.merchandise.image.altText ??
                                line.merchandise.product.title
                              }
                              width={160}
                              height={160}
                              sizes="80px"
                              className="h-full w-full object-contain"
                            />
                          )}
                        </Link>

                        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                          <div>
                            <Link
                              href={skuHref}
                              onClick={close}
                              className="line-clamp-2 text-xs font-bold leading-snug text-[#192B46] hover:text-[#B94417] sm:text-sm"
                            >
                              {line.merchandise.product.title}
                            </Link>
                            <p className="mt-0.5 text-[11px] font-semibold text-[#273447]">
                              {line.merchandise.title}
                              {line.merchandise.sku ? (
                                <span className="ml-1.5 font-mono text-[10px] text-[#B94417]">
                                  ({line.merchandise.sku})
                                </span>
                              ) : null}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1">
                              <div className="inline-flex items-center rounded-full border border-[#192B46]/20 bg-white">
                                <button
                                  type="button"
                                  onClick={() => updateItem(line.id, line.quantity - 1)}
                                  className="grid size-8 place-items-center rounded-full text-[#192B46] hover:bg-[#FFF8F0]"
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
                                  className="grid size-8 place-items-center rounded-full text-[#192B46] hover:bg-[#FFF8F0]"
                                  aria-label={`Aumentar cantidad de ${line.merchandise.product.title}`}
                                >
                                  <PlusIcon />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => removeItem(line.id)}
                                className="min-h-8 rounded-lg px-2 py-1 text-[11px] font-bold text-[#B94417] underline hover:bg-white"
                              >
                                Eliminar
                              </button>
                            </div>

                            <div className="shrink-0 text-right">
                              <span
                                data-testid={`cart-line-final-price-${line.id}`}
                                className="block font-mono text-xs font-extrabold tabular-nums text-[#192B46] sm:text-sm"
                              >
                                {formatCop(lineFinalCop)}
                              </span>
                              {bonus.eligible && lineBaseCop > lineFinalCop && (
                                <span className="block font-mono text-[10px] text-[#273447] line-through tabular-nums">
                                  {formatCop(lineBaseCop)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </li>
                    ),
                  )}
                </ul>
              </div>

              {/* Footer Compacto y Despejado: Desglose Breve + Un Solo Botón Principal */}
              <div className="shrink-0 border-t border-line bg-white px-4 py-3.5 sm:px-5">
                <div className="space-y-1 text-xs">
                  {totalDiscountCop > 0 && activeAppliedCode && (
                    <div className="flex items-center justify-between font-semibold text-[#B94417]">
                      <span>Bono activo ({activeAppliedCode} -5%):</span>
                      <span className="font-mono">-{formatCop(totalDiscountCop)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[#273447]">
                    <span>Flete / Envío (pago en línea):</span>
                    <strong className="font-bold text-[#192B46]">Gratis ($0 COP)</strong>
                  </div>
                  <div className="flex items-center justify-between border-t border-line pt-1.5 text-sm font-extrabold text-[#192B46]">
                    <span>Total a pagar:</span>
                    <span
                      data-testid="cart-drawer-final-total"
                      className="font-mono text-base text-[#B94417]"
                    >
                      {formatCop(finalTotalCop)}
                    </span>
                  </div>
                </div>

                <Link
                  href="/checkout"
                  onClick={() => {
                    if (activeAppliedCode) {
                      try {
                        window.sessionStorage.setItem(
                          "sambapet_active_coupon_v1",
                          activeAppliedCode,
                        );
                      } catch {
                        // Non-blocking
                      }
                    }
                    close();
                  }}
                  data-testid="cart-continue-to-checkout"
                  className="btn btn-primary arrow-link mt-3 flex min-h-12 w-full justify-center whitespace-normal text-center text-xs font-extrabold sm:text-sm"
                >
                  <span>Continuar al pago · {formatCop(finalTotalCop)}</span>
                  <ArrowRight />
                </Link>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Píldora Compacta del Ciclo Promocional Rotativo 7d/1d en Escritorio (Nunca invade móvil con sticky bar ni cookies) */}
      {hasMounted &&
        promoCycle.isActive &&
        !isOpen &&
        !isCheckoutOrAdmin &&
        !cookieBannerVisible && (
          <button
            type="button"
            data-testid="samba-promo-cycle-pill"
            onClick={() => {
              try {
                window.sessionStorage.setItem(
                  "sambapet_active_coupon_v1",
                  promoCycle.campaign.code,
                );
                window.dispatchEvent(
                  new CustomEvent("sambapet-coupon-change", {
                    detail: promoCycle.campaign.code,
                  }),
                );
              } catch {
                // Ignore
              }
              open();
            }}
            className={cn(
              "pointer-events-auto fixed left-4 z-[52] items-center gap-2 rounded-full border border-[#E2A856]/60 bg-[#192B46] px-3.5 py-2 text-xs font-extrabold text-[#FFF8F0] shadow-lg transition-transform hover:scale-[1.02]",
              hasMobileStickyBar ? "hidden lg:inline-flex lg:bottom-5" : "hidden md:inline-flex md:bottom-5",
            )}
          >
            <span className="text-[#E2A856]">
              🔥 {promoCycle.campaign.badgeLabel} ({promoCycle.campaign.code})
            </span>
            <span className="rounded-full bg-[#111E33] px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white">
              {promoCycle.formattedCountdown}
            </span>
          </button>
        )}
    </>
  );
}
