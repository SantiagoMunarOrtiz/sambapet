"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import {
  ArrowRight,
  BagIcon,
  CloseIcon,
  MenuIcon,
  SearchIcon,
  UserIcon,
} from "@/components/ui/Icons";
import { site } from "@/lib/utils/site";
import { cn } from "@/lib/utils";

export function Header() {
  const pathname = usePathname();
  const { cart, open } = useCart();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const overHero = pathname === "/";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.documentElement.style.overflow = menuOpen ? "hidden" : "";
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const isAdminRoute = pathname?.startsWith("/admin");
  const solid = scrolled || !overHero || menuOpen;

  if (isAdminRoute) {
    return null;
  }

  return (
    <>
      <a
        href="#main"
        className="fixed left-4 top-3 z-[80] -translate-y-20 rounded-full bg-ink px-4 py-2 text-sm text-bone focus:translate-y-0"
      >
        Saltar al contenido
      </a>
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 transition-[background-color,color,box-shadow,backdrop-filter] duration-500",
          solid
            ? "bg-bone/90 text-ink shadow-[0_1px_0_var(--color-line)] backdrop-blur-xl backdrop-saturate-150"
            : "border-b border-white/10 bg-char/55 text-bone backdrop-blur-md md:bg-transparent md:backdrop-blur-none",
        )}
      >
        <div className="container-x flex h-[var(--header-h)] items-center gap-3 sm:gap-5">
          <Link
            href="/"
            onClick={() => setMenuOpen(false)}
            className="flex shrink-0 items-center gap-2.5"
            aria-label="VIDECOL — inicio"
          >
            <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-white p-0.5 shadow-xs ring-1 ring-emerald-700/20 sm:size-11">
              <Image
                src={site.logo}
                alt="Logo VIDECOL Productos Ecológicos"
                width={44}
                height={44}
                priority
                className="h-full w-full object-contain"
              />
            </span>
            <div className="flex flex-col leading-none">
              <span className="font-[family-name:var(--font-display)] text-[1rem] font-bold tracking-[-0.02em] sm:text-[1.1rem]">
                VIDECOL
              </span>
              <span
                className={cn(
                  "text-[9px] font-semibold uppercase tracking-wider",
                  solid ? "text-[#047857]" : "text-emerald-300",
                )}
              >
                Productos Ecológicos
              </span>
            </div>
          </Link>

          {/* Navegación principal visible desde Escritorio (lg >= 1024px) */}
          <nav aria-label="Principal" className="mx-auto hidden lg:block">
            <ul className="flex items-center gap-5 whitespace-nowrap text-[0.82rem] xl:gap-7 xl:text-[0.88rem]">
              {site.nav.map((item) => {
                const isWaterNav = item.href.includes("WATER_FILTERS");
                return (
                  <li key={item.href} className="group relative flex items-center gap-2">
                    <Link
                      href={item.href}
                      className={cn(
                        "link-underline py-1 font-medium transition-colors",
                        solid
                          ? pathname === item.href
                            ? "font-semibold text-[#047857]"
                            : "text-ink/85 hover:text-[#047857]"
                          : "text-bone/90 hover:text-bone",
                      )}
                    >
                      {item.label}
                    </Link>
                    {isWaterNav && (
                      <div className="flex items-center gap-1.5">
                        <Link
                          href="/products/quavite-chrome-pro"
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors",
                            solid
                              ? "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:bg-[#047857] hover:text-white"
                              : "border-white/25 bg-white/10 text-bone hover:bg-white hover:text-ink",
                          )}
                        >
                          Comprar filtro
                        </Link>
                        <Link
                          href="/products/cartucho-aragon-multietapa"
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors",
                            solid
                              ? "border-[#047857]/30 bg-white text-[#047857] hover:bg-[#047857] hover:text-white"
                              : "border-white/25 bg-char/60 text-emerald-300 hover:bg-white hover:text-ink",
                          )}
                        >
                          Comprar cartucho de repuesto
                        </Link>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            <Link
              href="/rastrear"
              onClick={() => setMenuOpen(false)}
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-2.5 text-[11px] font-bold transition-colors sm:h-9 sm:px-3 sm:text-xs",
                solid
                  ? "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:bg-[#047857] hover:text-white"
                  : "border-white/25 bg-white/10 text-bone hover:bg-white hover:text-ink",
              )}
            >
              Rastrear mi pedido
            </Link>
            <Link
              href="/account"
              onClick={() => setMenuOpen(false)}
              className={cn(
                "hidden size-10 place-items-center rounded-full transition-colors sm:grid",
                solid ? "hover:bg-ink/5" : "hover:bg-white/10",
              )}
              aria-label="Mi cuenta"
              title="Mi cuenta"
            >
              <UserIcon />
            </Link>
            <Link
              href="/search"
              onClick={() => setMenuOpen(false)}
              className={cn(
                "grid size-9 place-items-center rounded-full transition-colors sm:size-10",
                solid ? "hover:bg-ink/5" : "hover:bg-white/10",
              )}
              aria-label="Buscar productos"
            >
              <SearchIcon />
            </Link>
            <button
              id="header-cart"
              suppressHydrationWarning
              onClick={() => {
                setMenuOpen(false);
                open();
              }}
              className={cn(
                "relative grid size-9 place-items-center rounded-full transition-colors sm:size-10",
                solid ? "hover:bg-ink/5" : "hover:bg-white/10",
              )}
              aria-label={`Abrir carrito, ${cart.totalQuantity} artículos`}
            >
              <BagIcon />
              <span
                suppressHydrationWarning
                className={cn(
                  "absolute right-0.5 top-0.5 grid min-w-[18px] place-items-center rounded-full bg-sage-deep px-1 text-[10px] font-semibold leading-[18px] text-white transition-transform duration-300",
                  cart.totalQuantity > 0 ? "scale-100" : "scale-0",
                )}
                aria-hidden
              >
                {cart.totalQuantity}
              </span>
            </button>
            <Link
              href="/products/quavite-chrome-pro"
              className="btn btn-primary ml-1.5 hidden min-h-10 px-4 text-[0.8rem] 2xl:inline-flex"
            >
              Ver filtro Geyser Euro
            </Link>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className={cn(
                "ml-0.5 grid size-10 place-items-center rounded-full transition-colors lg:hidden",
                solid ? "hover:bg-ink/5" : "hover:bg-white/10",
              )}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
            >
              {menuOpen ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </div>
      </header>

      {/* Menú Móvil y Tablet (< 1024px) */}
      <div
        id="mobile-menu"
        inert={!menuOpen}
        className={cn(
          "fixed inset-0 z-40 bg-bone pt-[var(--header-h)] transition-[opacity,visibility] duration-500 lg:hidden",
          menuOpen ? "visible opacity-100" : "invisible opacity-0",
        )}
      >
        <nav
          aria-label="Menú móvil"
          className="container-x flex h-full flex-col justify-between overflow-y-auto pb-[max(2rem,env(safe-area-inset-bottom))] pt-5"
        >
          <ul className="divide-y divide-line border-y border-line">
            {site.nav.map((item, i) => {
              const isWaterNav = item.href.includes("WATER_FILTERS");
              return (
                <li
                  key={item.href}
                  style={{ transitionDelay: menuOpen ? `${60 + i * 40}ms` : "0ms" }}
                  className={cn(
                    "py-3.5 transition-[opacity,transform] duration-500 ease-[var(--ease-out-expo)]",
                    menuOpen ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
                  )}
                >
                  <Link
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center justify-between"
                  >
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono text-xs text-sage-deep">0{i + 1}</span>
                      <span className="display-m text-ink">{item.label}</span>
                    </div>
                    <ArrowRight size={18} className="text-mute" />
                  </Link>
                  {isWaterNav && (
                    <div className="mt-3 grid grid-cols-1 gap-2 pl-7 sm:grid-cols-2">
                      <Link
                        href="/products/quavite-chrome-pro"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-extrabold text-[#047857]"
                      >
                        <span>💧 Comprar filtro Geyser Euro</span>
                        <ArrowRight size={13} />
                      </Link>
                      <Link
                        href="/products/cartucho-aragon-multietapa"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between rounded-xl border border-[#047857]/30 bg-white px-3.5 py-2.5 text-xs font-extrabold text-[#047857]"
                      >
                        <span>🔄 Comprar cartucho de repuesto</span>
                        <ArrowRight size={13} />
                      </Link>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="mt-6 space-y-3">
            <div className="rounded-2xl border border-emerald-700/20 bg-emerald-50/70 p-4">
              <p className="eyebrow text-[#047857]">VIDECOL · Productos Ecológicos SAS</p>
              <p className="mt-1 text-xs text-mute">
                Filtros de agua Geyser Aragon y productos ecológicos 100% compostables en Colombia.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href="/products/quavite-chrome-pro"
                onClick={() => setMenuOpen(false)}
                className="btn w-full bg-[#047857] text-xs font-bold text-white hover:bg-[#065f46]"
              >
                Ver filtro Geyser Euro
              </Link>
              <Link
                href="/rastrear"
                onClick={() => setMenuOpen(false)}
                className="btn btn-ghost w-full text-xs font-bold"
              >
                Rastrear mi pedido
              </Link>
            </div>
            <div className="flex items-center justify-between pt-2 text-xs text-mute">
              <Link href="/account" onClick={() => setMenuOpen(false)} className="font-semibold text-ink hover:text-[#047857]">
                Mi cuenta
              </Link>
              <Link href="/rastrear" onClick={() => setMenuOpen(false)} className="font-semibold text-[#047857] hover:text-ink">
                Rastrear mi pedido
              </Link>
              <Link
                href="/cart"
                onClick={() => setMenuOpen(false)}
                suppressHydrationWarning
                className="hover:text-ink"
              >
                Carrito (<span suppressHydrationWarning>{cart.totalQuantity}</span>)
              </Link>
            </div>
          </div>
        </nav>
      </div>
    </>
  );
}
