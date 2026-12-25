"use client";

/**
 * Static Mobile Coverage Summary (`< 768px`, `md:hidden`).
 * Replaces the infinite scrolling marquee with a zero-animation concise line.
 */
export function MobileShippingMarquee() {
  return (
    <div
      data-testid="mobile-shipping-marquee"
      className="border-b border-[#E2A856]/30 bg-[#192B46] px-3 py-1.5 text-center text-[11px] font-semibold text-[#FFF8F0] md:hidden"
    >
      <span>100 % Natural · Libre de carnaza · Envíos a los 32 departamentos de Colombia</span>
    </div>
  );
}
