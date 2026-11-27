"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { trackStorefrontTelemetryAction } from "@/app/actions/commerce";
import { WhatsAppIcon } from "@/components/ui/Icons";
import { site } from "@/lib/utils/site";
import { cn } from "@/lib/utils";

/**
 * Botón flotante exclusivo de WhatsApp de Samba Pet.
 * Se oculta automáticamente en /checkout y /admin (para nunca obstruir los controles de pago móvil)
 * y cuando el usuario llega al pie de página (#site-footer).
 */
export function WhatsAppFloat() {
  const pathname = usePathname();
  const [hiddenByFooter, setHiddenByFooter] = useState(false);

  const isCheckoutOrAdmin =
    pathname?.startsWith("/checkout") || pathname?.startsWith("/admin");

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
        "fixed bottom-24 right-4 z-[55] transition-all duration-300 sm:bottom-6 sm:right-6",
        hiddenByFooter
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
        className="group relative flex items-center rounded-full border border-white/25 bg-[#25D366] p-3.5 text-white shadow-[0_10px_28px_rgb(37_211_102/0.38)] transition-all duration-300 hover:scale-[1.05] hover:bg-[#1ebe5d] hover:shadow-[0_14px_36px_rgb(37_211_102/0.5)] active:scale-95"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 animate-ping rounded-full bg-[#25D366]/30 [animation-duration:3s]"
        />

        <WhatsAppIcon size={24} />

        <span className="max-w-0 overflow-hidden whitespace-nowrap text-xs font-semibold transition-all duration-300 group-hover:ml-2.5 group-hover:max-w-[180px] group-hover:pr-1">
          Asesoría Samba Pet
        </span>
      </a>
    </div>
  );
}
