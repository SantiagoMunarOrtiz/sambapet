"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { useSambaPetExperience } from "@/components/storefront/SambaPetExperienceProvider";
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
  const { openFoodFinder, openReviewsPanel, openDistributorForm } =
    useSambaPetExperience();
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
        className="fixed left-4 top-3 z-[80] -translate-y-20 rounded-full bg-[#192B46] px-4 py-2 text-sm text-[#FFF8F0] focus:translate-y-0"
      >
        Saltar al contenido
      </a>
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 transition-[background-color,color,box-shadow,backdrop-filter] duration-500",
          solid
            ? "bg-[#FFF8F0]/95 text-[#192B46] shadow-[0_1px_0_var(--color-line)] backdrop-blur-xl backdrop-saturate-150"
            : "border-b border-white/12 bg-[#192B46]/70 text-[#FFF8F0] backdrop-blur-md",
        )}
      >
        <div className="container-x flex h-[var(--header-h)] items-center gap-3 sm:gap-5">
          <Link
            href="/"
            onClick={() => setMenuOpen(false)}
            className="flex shrink-0 items-center gap-2.5"
            aria-label="Samba Pet — inicio"
          >
            <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-white p-1 shadow-xs ring-1 ring-[#192B46]/15 sm:size-12">
              <Image
                src={site.logo}
                alt="Logo oficial Samba Pet"
                width={48}
                height={48}
                priority
                className="h-full w-full object-contain"
              />
            </span>
            <div className="flex flex-col leading-none">
              <span
                className={cn(
                  "font-[family-name:var(--font-display)] text-[1.05rem] font-bold tracking-[-0.02em] sm:text-[1.15rem]",
                  solid ? "text-[#192B46]" : "text-white",
                )}
              >
                SAMBA PET
              </span>
              <span
                className={cn(
                  "text-[9px] font-semibold uppercase tracking-wider",
                  solid ? "text-[#B94417]" : "text-[#E2A856]",
                )}
              >
                Productos para Perros
              </span>
            </div>
          </Link>

          {/* Navegación principal visible en Escritorio (lg >= 1024px) */}
          <nav aria-label="Principal" className="mx-auto hidden lg:block">
            <ul className="flex items-center gap-4 whitespace-nowrap text-[0.84rem] xl:gap-6 xl:text-[0.88rem]">
              <li>
                <button
                  type="button"
                  data-testid="nav-food-finder-btn"
                  onClick={openFoodFinder}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-extrabold transition-all duration-200 hover:-translate-y-0.5",
                    solid
                      ? "border-[#B94417]/30 bg-[#FFF8F0] text-[#B94417] hover:bg-[#B94417] hover:text-white"
                      : "border-white/30 bg-white/15 text-white hover:bg-white hover:text-[#192B46]",
                  )}
                >
                  <span aria-hidden>🐾</span>
                  <span>Encuentra su alimento</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  data-testid="nav-reviews-btn"
                  onClick={() => openReviewsPanel()}
                  className={cn(
                    "inline-flex items-center gap-1.5 py-1 font-semibold transition-colors",
                    solid
                      ? "text-[#192B46]/90 hover:text-[#B94417]"
                      : "text-[#FFF8F0]/90 hover:text-white",
                  )}
                >
                  <span className="text-[#E2A856]" aria-hidden>
                    ★
                  </span>
                  <span>Reseñas</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  data-testid="nav-distributor-btn"
                  onClick={openDistributorForm}
                  className={cn(
                    "rounded-full border px-3.5 py-1 text-xs font-bold transition-colors",
                    solid
                      ? "border-[#192B46]/25 bg-white text-[#192B46] hover:border-[#B94417] hover:text-[#B94417]"
                      : "border-white/30 bg-white/10 text-white hover:bg-white hover:text-[#192B46]",
                  )}
                >
                  Ser distribuidor
                </button>
              </li>
            </ul>
          </nav>

          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            <Link
              href="/rastrear"
              onClick={() => setMenuOpen(false)}
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-2.5 text-[11px] font-bold transition-colors sm:h-9 sm:px-3 sm:text-xs",
                solid
                  ? "border-[#192B46]/20 bg-white text-[#192B46] hover:bg-[#192B46] hover:text-white"
                  : "border-white/25 bg-white/10 text-white hover:bg-white hover:text-[#192B46]",
              )}
            >
              Rastrear mi pedido
            </Link>
            <Link
              href="/account"
              onClick={() => setMenuOpen(false)}
              className={cn(
                "hidden size-10 place-items-center rounded-full transition-colors sm:grid",
                solid ? "hover:bg-[#192B46]/5" : "hover:bg-white/10",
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
                solid ? "hover:bg-[#192B46]/5" : "hover:bg-white/10",
              )}
              aria-label="Buscar productos para perros"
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
                solid ? "hover:bg-[#192B46]/5" : "hover:bg-white/10",
              )}
              aria-label={`Abrir carrito, ${cart.totalQuantity} artículos`}
            >
              <BagIcon />
              <span
                suppressHydrationWarning
                className={cn(
                  "absolute right-0.5 top-0.5 grid min-w-[18px] place-items-center rounded-full bg-[#B94417] px-1 text-[10px] font-semibold leading-[18px] text-white transition-transform duration-300",
                  cart.totalQuantity > 0 ? "scale-100" : "scale-0",
                )}
                aria-hidden
              >
                {cart.totalQuantity}
              </span>
            </button>
            <Link
              href="/products"
              className="btn btn-primary ml-1.5 hidden min-h-10 px-4 text-[0.8rem] xl:inline-flex"
            >
              Ver productos
            </Link>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className={cn(
                "ml-0.5 grid size-10 place-items-center rounded-full transition-colors lg:hidden",
                solid ? "hover:bg-[#192B46]/5" : "hover:bg-white/10",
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
          "fixed inset-0 z-40 bg-[#FFF8F0] pt-[var(--header-h)] transition-[opacity,visibility] duration-500 lg:hidden",
          menuOpen ? "visible opacity-100" : "invisible opacity-0",
        )}
      >
        <nav
          aria-label="Menú móvil"
          className="container-x flex h-full flex-col justify-between overflow-y-auto pb-[max(2rem,env(safe-area-inset-bottom))] pt-5"
        >
          <ul className="divide-y divide-line border-y border-line">
            <li
              style={{ transitionDelay: menuOpen ? "60ms" : "0ms" }}
              className={cn(
                "transition-[opacity,transform] duration-500",
                menuOpen ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
              )}
            >
              <button
                type="button"
                data-testid="mobile-nav-food-finder-btn"
                onClick={() => {
                  setMenuOpen(false);
                  openFoodFinder();
                }}
                className="display-m flex w-full items-center justify-between py-4 text-left text-[#B94417] hover:text-[#192B46]"
              >
                <span>🐾 Encuentra su alimento</span>
                <ArrowRight size={20} />
              </button>
            </li>
            <li
              style={{ transitionDelay: menuOpen ? "100ms" : "0ms" }}
              className={cn(
                "transition-[opacity,transform] duration-500",
                menuOpen ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
              )}
            >
              <button
                type="button"
                data-testid="mobile-nav-reviews-btn"
                onClick={() => {
                  setMenuOpen(false);
                  openReviewsPanel();
                }}
                className="display-m flex w-full items-center justify-between py-4 text-left text-[#192B46] hover:text-[#B94417]"
              >
                <span>★ Reseñas</span>
                <ArrowRight size={20} />
              </button>
            </li>
            <li
              style={{ transitionDelay: menuOpen ? "140ms" : "0ms" }}
              className={cn(
                "transition-[opacity,transform] duration-500",
                menuOpen ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
              )}
            >
              <button
                type="button"
                data-testid="mobile-nav-distributor-btn"
                onClick={() => {
                  setMenuOpen(false);
                  openDistributorForm();
                }}
                className="display-m flex w-full items-center justify-between py-4 text-left text-[#192B46] hover:text-[#B94417]"
              >
                <span>Ser distribuidor</span>
                <ArrowRight size={20} />
              </button>
            </li>
          </ul>

          <div className="mt-6 space-y-3">
            <Link
              href="/products"
              onClick={() => setMenuOpen(false)}
              className="btn btn-primary arrow-link w-full"
            >
              Ver productos <ArrowRight />
            </Link>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  openDistributorForm();
                }}
                className="btn btn-secondary w-full text-xs"
              >
                Quiero ser distribuidor
              </button>
              <Link
                href="/rastrear"
                onClick={() => setMenuOpen(false)}
                className="btn btn-ghost w-full text-xs"
              >
                Rastrear mi pedido
              </Link>
            </div>
            <div className="flex items-center justify-between pt-2 text-xs text-[#273447]">
              <span>SAMBA PET S.A.S. · Colombia</span>
              <Link
                href="/account"
                onClick={() => setMenuOpen(false)}
                className="font-semibold text-[#192B46] underline"
              >
                Mis pedidos / Volver a comprar
              </Link>
            </div>
          </div>
        </nav>
      </div>
    </>
  );
}
