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
    title: "Alimentos para Perros",
    links: [
      { label: "Ver productos", href: "/products" },
      { label: "Alimento seco adultos (14 mm)", href: "/products/alimento-seco-horneado-perros-samba-pet" },
      { label: "Alimento seco cachorros y pequeños (9 mm)", href: "/products/pouch-dispensador-hermetico-paseo-samba-pet" },
      { label: "Galletas de hígado horneadas", href: "/products/galletas-de-higado-samba-pet" },
      { label: "Quiero ser distribuidor", href: "/distribuidores#formulario-distribuidor" },
    ],
  },
  {
    title: "Pedidos y Reposición",
    links: [
      { label: "Catálogo completo", href: "/products" },
      { label: "Pedidos anteriores · Volver a comprar", href: "/account" },
      { label: "Rastrear mi pedido", href: "/rastrear" },
      { label: "Opiniones de compradores", href: "/resenas" },
      { label: "Finalizar compra", href: "/checkout" },
    ],
  },
  {
    title: "Legal y Garantías",
    links: [
      { label: "Privacidad de datos", href: "/policies/privacy" },
      { label: "Términos y condiciones", href: "/policies/terms" },
      { label: "Política de envíos", href: "/policies/shipping" },
      { label: "Devoluciones y garantía", href: "/policies/returns" },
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
    <footer id="site-footer" className="relative overflow-hidden bg-[#192B46] text-[#FFF8F0]">
      <div className="container-x pb-12 pt-16 sm:pt-20 md:pt-28">
        <div className="grid gap-12 md:grid-cols-12 md:gap-14">
          <div className="md:col-span-5">
            <Link href="/" className="inline-flex items-center gap-3" aria-label="Samba Pet — inicio">
              <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-white p-1.5 shadow-sm">
                <Image
                  src={site.logo}
                  alt="Logo oficial Samba Pet"
                  width={56}
                  height={56}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-contain"
                />
              </span>
              <div>
                <span className="display-s block text-white">SAMBA PET</span>
                <span className="text-xs font-semibold text-[#E2A856]">
                  {site.legalName} · NIT {site.nit} · INDUSTRIA COLOMBIANA
                </span>
              </div>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#FFF8F0]/80">
              Fabricamos y comercializamos snacks horneados de hígado, alimento seco balanceado y accesorios dispensadores para perros con venta al detal y por volumen en toda Colombia.
            </p>
            <p className="mt-2 text-xs font-semibold text-[#E2A856]">
              WhatsApp Oficial de Ventas, Tallas y Mayoristas:{" "}
              <a
                href={site.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-white"
              >
                +57 315 589 4782
              </a>
            </p>

            <div className="mt-6">
              <p className="eyebrow text-[#FFF8F0]/50">Síguenos en Redes Oficiales</p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
                {site.social.map((s) => (
                  <a
                    key={s.label}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${s.label} (${s.handle})`}
                    className="group inline-flex w-full items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.06] py-1.5 pl-1.5 pr-4 text-xs font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:border-white/40 hover:bg-white/[0.12] sm:w-auto"
                  >
                    <span
                      className={`grid size-8 place-items-center rounded-full transition-transform duration-200 group-hover:scale-105 ${getSocialColorClasses(
                        s.platform,
                      )}`}
                    >
                      <SocialBrandLogo platform={s.platform} size={16} />
                    </span>
                    <div className="flex flex-col leading-tight">
                      <span className="font-semibold text-white">{s.label}</span>
                      <span className="text-[10px] text-[#FFF8F0]/65">{s.handle}</span>
                    </div>
                  </a>
                ))}
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 md:flex-row md:flex-wrap">
              <Link
                href="/products"
                className="btn btn-primary w-full md:w-auto"
              >
                Ver productos
              </Link>
              <Link href="/distribuidores#formulario-distribuidor" className="btn btn-ghost-light w-full md:w-auto">
                Quiero ser distribuidor
              </Link>
              <Link href="/account" className="btn btn-ghost-light w-full md:w-auto">
                Volver a comprar
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-8 sm:grid-cols-3 md:col-span-7">
            {columns.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <p className="eyebrow text-[#E2A856]">{col.title}</p>
                <ul className="mt-4 space-y-2.5 text-sm sm:mt-5 sm:space-y-3">
                  {col.links.map((l) => (
                    <li key={`${col.title}-${l.label}`}>
                      <Link href={l.href} className="link-underline text-[#FFF8F0]/85 hover:text-white">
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
          className="pointer-events-none mt-16 select-none whitespace-nowrap font-[family-name:var(--font-display)] text-[14vw] font-semibold leading-[0.8] tracking-[-0.06em] text-white/[0.06] sm:mt-20 md:text-[12vw]"
        >
          SAMBA PET
        </p>

        <div className="mt-8 flex flex-col gap-5 border-t border-white/15 pt-7 text-xs text-[#FFF8F0]/60 sm:text-sm md:flex-row md:items-center md:justify-between">
          <p>© {site.legalName} (NIT {site.nit}). Todos los derechos reservados.</p>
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
