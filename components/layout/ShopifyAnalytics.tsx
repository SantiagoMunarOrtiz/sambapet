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

const CONSENT_KEY = "quavite_consent";
const shopId = process.env.NEXT_PUBLIC_SHOPIFY_SHOP_ID ?? "";
const storefrontId = process.env.NEXT_PUBLIC_SHOPIFY_STOREFRONT_ID || undefined;
const shopDomain = process.env.NEXT_PUBLIC_SHOPIFY_CHECKOUT_DOMAIN || undefined;
const currency = (process.env.NEXT_PUBLIC_SHOPIFY_CURRENCY ?? "USD") as CurrencyCode;
const enabled = Boolean(shopId);

type Consent = "granted" | "denied" | null;

const readConsent = (): Consent => {
  if (typeof window === "undefined") return null;
  const v = window.localStorage.getItem(CONSENT_KEY);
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
    window.localStorage.setItem(CONSENT_KEY, value);
    setConsent(value);
  };

  if (!ready || consent !== null) return null;

  return (
    <div
      role="region"
      aria-label="Consentimiento de cookies"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-xl flex-col gap-3.5 rounded-2xl border border-line bg-bone/95 p-4 text-xs shadow-xl backdrop-blur-md sm:flex-row sm:items-center sm:p-5 sm:text-sm"
    >
      <p className="flex-1 text-mute">
        Utilizamos cookies para el funcionamiento del carrito y, con tu autorización, para analíticas.{" "}
        <Link href="/policies/privacy" className="underline underline-offset-2 hover:text-ink">
          Privacidad
        </Link>
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button id="consent-decline" onClick={() => decide("denied")} className="btn btn-ghost min-h-10 px-4 text-xs sm:text-sm">
          Rechazar
        </button>
        <button id="consent-accept" onClick={() => decide("granted")} className="btn btn-primary min-h-10 px-4 text-xs sm:text-sm">
          Aceptar
        </button>
      </div>
    </div>
  );
}
