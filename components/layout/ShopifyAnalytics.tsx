"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AnalyticsEventName,
  getClientBrowserParameters,
  sendShopifyAnalytics,
  type ShopifyAddToCartPayload,
  type ShopifyPageViewPayload,
} from "@shopify/hydrogen-react";
import type { CurrencyCode } from "@shopify/hydrogen-react/storefront-api-types";
import type { Cart } from "@/lib/shopify/types";
import { cn } from "@/lib/utils";

export const SAMBAPET_CONSENT_KEY = "sambapet_consent";
const shopId = process.env.NEXT_PUBLIC_SHOPIFY_SHOP_ID ?? "";
const storefrontId = process.env.NEXT_PUBLIC_SHOPIFY_STOREFRONT_ID || undefined;
const shopDomain = process.env.NEXT_PUBLIC_SHOPIFY_CHECKOUT_DOMAIN || undefined;
const currency = (process.env.NEXT_PUBLIC_SHOPIFY_CURRENCY ?? "COP") as CurrencyCode;
const enabled = Boolean(shopId);

type Consent = "granted" | "denied" | null;

const readConsent = (): Consent => {
  if (typeof window === "undefined") return null;
  const v = window.localStorage.getItem(SAMBAPET_CONSENT_KEY);
  return v === "granted" || v === "denied" ? v : null;
};

export function trackAddToCart(cart: Cart, variantId: string, quantity: number) {
  if (!enabled || readConsent() !== "granted" || !cart.id) return;
  const line = cart.lines.find((l) => l.merchandise.id === variantId);
  const payload: ShopifyAddToCartPayload = {
    ...getClientBrowserParameters(),
    hasUserConsent: true,
    shopId,
    storefrontId,
    currency,
    cartId: cart.id,
    totalValue: line ? Number(line.merchandise.price.amount) * quantity : undefined,
  };
  void sendShopifyAnalytics({ eventName: AnalyticsEventName.ADD_TO_CART, payload }, shopDomain);
}

export function ShopifyAnalytics() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<Consent>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setConsent(readConsent());
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!enabled || consent !== "granted") return;
    const payload: ShopifyPageViewPayload = {
      ...getClientBrowserParameters(),
      hasUserConsent: true,
      shopId,
      storefrontId,
      currency,
      pageType: pathname.startsWith("/products/")
        ? "product"
        : pathname.startsWith("/collections/")
          ? "collection"
          : pathname === "/"
            ? "index"
            : "page",
    };
    void sendShopifyAnalytics({ eventName: AnalyticsEventName.PAGE_VIEW, payload }, shopDomain);
  }, [pathname, consent]);

  const decide = (value: Exclude<Consent, null>) => {
    try {
      window.localStorage.setItem(SAMBAPET_CONSENT_KEY, value);
      window.dispatchEvent(new CustomEvent("sambapet-consent-change", { detail: value }));
    } catch {
      // Ignore storage error
    }
    setConsent(value);
  };

  const isAdminOrCheckout =
    pathname?.startsWith("/admin") || pathname?.startsWith("/checkout");
  const hasMobileStickyBar = Boolean(
    pathname?.startsWith("/products/") && pathname !== "/products",
  );

  if (!ready || consent !== null || isAdminOrCheckout) return null;

  return (
    <div
      role="region"
      aria-label="Consentimiento de cookies Samba Pet"
      className={cn(
        "fixed inset-x-3 z-[60] mx-auto flex max-w-xl flex-col gap-3 rounded-2xl border border-[#192B46]/18 bg-[#FFF8F0] p-4 text-xs text-[#192B46] shadow-xl sm:flex-row sm:items-center sm:p-4 sm:text-sm",
        hasMobileStickyBar ? "bottom-20 lg:bottom-4" : "bottom-3 sm:bottom-4",
      )}
    >
      <p className="flex-1 text-[#273447]">
        Usamos cookies técnicas para tu carrito en Samba Pet y, con tu permiso, para medición anónima.{" "}
        <Link href="/policies/privacy" className="font-semibold text-[#192B46] underline underline-offset-2 hover:text-[#B94417]">
          Privacidad
        </Link>
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button
          id="consent-decline"
          type="button"
          onClick={() => decide("denied")}
          className="btn btn-ghost min-h-10 px-4 text-xs sm:text-sm"
        >
          Rechazar
        </button>
        <button
          id="consent-accept"
          type="button"
          onClick={() => decide("granted")}
          className="btn btn-primary min-h-10 px-4 text-xs sm:text-sm"
        >
          Aceptar
        </button>
      </div>
    </div>
  );
}
