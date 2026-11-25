import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import {
  FacebookIcon,
  InstagramIcon,
  TikTokIcon,
} from "@/components/ui/Icons";
import { site } from "@/lib/utils/site";
import { CountrySelector } from "./CountrySelector";

const columns = [
  {
    title: "Líneas de Negocio",
    links: [
      { label: "Filtros de agua y cartuchos", href: "/products?linea=WATER_FILTERS" },
      { label: "Comprar filtro Geyser Euro", href: "/products/quavite-chrome-pro" },
      { label: "Comprar cartucho de repuesto", href: "/products/cartucho-aragon-multietapa" },
      { label: "Desechables ecológicos", href: "/products?linea=ECOLOGICAL_PRODUCTS" },
      { label: "Quiero ser distribuidor", href: "/distribuidores" },
    ],
  },
  {
    title: "Catálogo, Opiniones y Pedidos",
    links: [
      { label: "Ver todo el catálogo", href: "/products" },
      { label: "Todas las reseñas", href: "/resenas" },
      { label: "Rastrear mi pedido", href: "/rastrear" },
      { label: "Mi cuenta", href: "/account" },
      { label: "Finalizar compra", href: "/checkout" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacidad", href: "/policies/privacy" },
      { label: "Términos", href: "/policies/terms" },
      { label: "Envíos", href: "/policies/shipping" },
      { label: "Devoluciones", href: "/policies/returns" },
    ],
  },
];

function SocialBrandLogo({ platform, size = 18 }: { platform: string; size?: number }) {
  switch (platform) {
    case "instagram":
      return <InstagramIcon size={size} />;
    case "facebook":
      return <FacebookIcon size={size} />;
    case "tiktok":
      return <TikTokIcon size={size} />;
    default:
      return <InstagramIcon size={size} />;
  }
}

function getSocialColorClasses(platform: string) {
  switch (platform) {
    case "instagram":
      return "bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] text-white";
    case "facebook":
      return "bg-[#1877F2] text-white";
    case "tiktok":
      return "bg-bone text-char";
    default:
      return "bg-bone/15 text-bone";
  }
}

export function Footer() {
  return (
    <footer id="site-footer" className="relative overflow-hidden bg-char text-bone">
      <div className="container-x pb-12 pt-16 sm:pt-20 md:pt-28">
        <div className="grid gap-12 md:grid-cols-12 md:gap-14">
          <div className="md:col-span-5">
            <Link href="/" className="inline-flex items-center gap-3" aria-label="VIDECOL — inicio">
              <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-white p-1 shadow-sm">
                <Image
                  src={site.logo}
                  alt="Logo VIDECOL Productos Ecológicos"
                  width={56}
                  height={56}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-contain"
                />
              </span>
              <div>
                <span className="display-s block text-bone">VIDECOL</span>
                <span className="text-xs font-semibold text-emerald-400">
                  PRODUCTOS ECOLÓGICOS SAS · NIT 901.674.642 · +5 AÑOS DE TRAYECTORIA
                </span>
              </div>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-bone/75">
              Filtros de agua y cartuchos Geyser Aragon, junto con nuestra línea de productos ecológicos y 100% compostables con envío a toda Colombia.
            </p>
            <p className="mt-2 text-xs font-semibold text-emerald-400">
              WhatsApp Oficial de Ventas y Soporte:{" "}
              <a
                href={site.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-bone"
              >
                +57 315 589 4782
              </a>
            </p>

            {/* Único punto estratégico de Redes Sociales con Logos Oficiales */}
            <div className="mt-6">
              <p className="eyebrow text-bone/45">Síguenos en Redes Oficiales</p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
                {site.social.map((s) => (
                  <a
                    key={s.label}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${s.label} (${s.handle})`}
                    className="group inline-flex w-full items-center gap-2.5 rounded-full border border-line-dark bg-bone/[0.06] py-1.5 pl-1.5 pr-4 text-xs font-medium text-bone transition-all duration-200 hover:-translate-y-0.5 hover:border-bone/40 hover:bg-bone/[0.12] sm:w-auto"
                  >
                    <span
                      className={`grid size-8 place-items-center rounded-full transition-transform duration-200 group-hover:scale-105 ${getSocialColorClasses(
                        s.platform,
                      )}`}
                    >
                      <SocialBrandLogo platform={s.platform} size={16} />
                    </span>
                    <div className="flex flex-col leading-tight">
                      <span className="font-semibold text-bone">{s.label}</span>
                      <span className="text-[10px] text-bone/55">{s.handle}</span>
                    </div>
                  </a>
                ))}
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 md:flex-row md:flex-wrap">
              <Link
                href="/products"
                className="btn w-full bg-[#047857] text-white hover:bg-[#065f46] md:w-auto"
              >
                Explorar Catálogo
              </Link>
              <Link href="/distribuidores" className="btn btn-ghost-light w-full md:w-auto">
                Ser Distribuidores
              </Link>
              <Link href="/resenas" className="btn btn-ghost-light w-full md:w-auto">
                Reseñas
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-8 sm:grid-cols-3 md:col-span-7">
            {columns.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <p className="eyebrow text-bone/45">{col.title}</p>
                <ul className="mt-4 space-y-2.5 text-sm sm:mt-5 sm:space-y-3">
                  {col.links.map((l) => (
                    <li key={`${col.title}-${l.label}`}>
                      <Link href={l.href} className="link-underline text-bone/80 hover:text-bone">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <p
          aria-hidden
          className="pointer-events-none mt-16 select-none whitespace-nowrap font-[family-name:var(--font-display)] text-[17vw] font-semibold leading-[0.8] tracking-[-0.06em] text-bone/[0.06] sm:mt-20 md:text-[14vw]"
        >
          VIDECOL
        </p>

        <div className="mt-8 flex flex-col gap-5 border-t border-line-dark pt-7 text-xs text-bone/50 sm:text-sm md:flex-row md:items-center md:justify-between">
          <p>© VIDECOL PRODUCTOS ECOLÓGICOS SAS (NIT 901.674.642). Todos los derechos reservados.</p>
          <div className="flex flex-wrap items-center gap-6">
            <Suspense fallback={null}>
              <CountrySelector />
            </Suspense>
          </div>
        </div>
      </div>
    </footer>
  );
}
