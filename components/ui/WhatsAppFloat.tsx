"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { trackStorefrontTelemetryAction } from "@/app/actions/commerce";
import { SAMBAPET_CONSENT_KEY } from "@/components/layout/ShopifyAnalytics";
import { WhatsAppIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";
import { site } from "@/lib/utils/site";

/**
 * Botón flotante de WhatsApp de SAMBA PET S.A.S.:
 * - Sube a `bottom-24` cuando existe una barra inferior fija (ficha de producto móvil) o aviso de cookies
 *   para no superponerse nunca con los botones de compra o consentimiento.
 * - Se oculta en `/checkout`, `/admin` y al llegar al pie de página (`#site-footer`).
 */
export function WhatsAppFloat() {
  const pathname = usePathname();
  const [hiddenByFooter, setHiddenByFooter] = useState(false);
  const [cookieBannerVisible, setCookieBannerVisible] = useState(false);
  const [keyboardInputFocused, setKeyboardInputFocused] = useState(false);

  const isCheckoutOrAdmin =
    pathname?.startsWith("/checkout") || pathname?.startsWith("/admin");
  const hasProductStickyBar = Boolean(
    pathname?.startsWith("/products/") && pathname !== "/products",
  );

  useEffect(() => {
    const syncConsent = () => {
      try {
        const val = window.localStorage.getItem(SAMBAPET_CONSENT_KEY);
        setCookieBannerVisible(val !== "granted" && val !== "denied");
      } catch {
        setCookieBannerVisible(false);
      }
    };
    syncConsent();
    const onFocusIn = (e: FocusEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        setKeyboardInputFocused(true);
      }
    };
    const onFocusOut = () => setKeyboardInputFocused(false);
    window.addEventListener("sambapet-consent-change", syncConsent);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      window.removeEventListener("sambapet-consent-change", syncConsent);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  useEffect(() => {
    const footer = document.getElementById("site-footer");
    if (!footer) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setHiddenByFooter(entry.isIntersecting);
        }
      },
      { threshold: 0.15 },
    );

    io.observe(footer);
    return () => io.disconnect();
  }, []);

  if (isCheckoutOrAdmin) {
    return null;
  }

  return (
    <div
      className={cn(
        "fixed right-4 z-[55] transition-all duration-300 sm:right-6",
        hasProductStickyBar
          ? "bottom-24 lg:bottom-6"
          : cookieBannerVisible
            ? "bottom-28 sm:bottom-24"
            : "bottom-5 sm:bottom-6",
        hiddenByFooter || keyboardInputFocused
          ? "pointer-events-none translate-y-4 scale-90 opacity-0"
          : "pointer-events-auto translate-y-0 scale-100 opacity-100",
      )}
    >
      <a
        href={site.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          try {
            if (typeof window === "undefined") return;
            let sid = window.sessionStorage.getItem("sambapet_pseudo_session");
            if (!sid) {
              sid = `s-${Math.random().toString(36).slice(2, 11)}-${Date.now()}`;
              window.sessionStorage.setItem("sambapet_pseudo_session", sid);
            }
            const handleMatch = pathname?.startsWith("/products/")
              ? pathname.replace("/products/", "").split("/")[0]
              : "galletas-de-higado-samba-pet";
            void trackStorefrontTelemetryAction({
              sessionHash: sid,
              eventType: "WHATSAPP_CLICK",
              productHandle: handleMatch || "galletas-de-higado-samba-pet",
            });
          } catch {
            // Non-blocking
          }
        }}
        aria-label="Escribir por WhatsApp a Samba Pet"
        className="group relative flex items-center rounded-full border border-white/30 bg-[#25D366] p-3.5 text-white shadow-[0_10px_28px_rgb(37_211_102/0.38)] transition-all duration-300 hover:scale-[1.05] hover:bg-[#1ebe5d] active:scale-95"
      >
        <WhatsAppIcon size={24} />
        <span className="max-w-0 overflow-hidden whitespace-nowrap text-xs font-semibold transition-all duration-300 group-hover:ml-2.5 group-hover:max-w-[180px] group-hover:pr-1">
          Asesoría Samba Pet
        </span>
      </a>
    </div>
  );
}
