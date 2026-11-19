"use client";

import { useEffect, useState } from "react";
import { WhatsAppIcon } from "@/components/ui/Icons";
import { site } from "@/lib/utils/site";
import { cn } from "@/lib/utils";

/**
 * Botón flotante exclusivo de WhatsApp.
 * Se oculta automáticamente cuando el usuario llega al pie de página (#site-footer).
 */
export function WhatsAppFloat() {
  const [hiddenByFooter, setHiddenByFooter] = useState(false);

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

  return (
    <div
      className={cn(
        "fixed bottom-4 right-4 z-[55] transition-all duration-300 sm:bottom-6 sm:right-6",
        hiddenByFooter
          ? "pointer-events-none translate-y-4 scale-90 opacity-0"
          : "pointer-events-auto translate-y-0 scale-100 opacity-100",
      )}
    >
      <a
        href={site.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Escribir por WhatsApp a Quavite"
        className="group relative flex items-center rounded-full border border-white/25 bg-[#25D366] p-3.5 text-white shadow-[0_10px_28px_rgb(37_211_102/0.38)] transition-all duration-300 hover:scale-[1.05] hover:bg-[#1ebe5d] hover:shadow-[0_14px_36px_rgb(37_211_102/0.5)] active:scale-95"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 animate-ping rounded-full bg-[#25D366]/30 [animation-duration:3s]"
        />

        <WhatsAppIcon size={24} />

        <span className="max-w-0 overflow-hidden whitespace-nowrap text-xs font-semibold transition-all duration-300 group-hover:ml-2.5 group-hover:max-w-[170px] group-hover:pr-1">
          ¿Hablamos por WhatsApp?
        </span>
      </a>
    </div>
  );
}
