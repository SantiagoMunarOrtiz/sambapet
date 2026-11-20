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
    title: "Explorar",
    links: [
      { label: "Productos", href: "/products" },
      { label: "Reseñas Verificadas", href: "/#reviews" },
      { label: "Tecnología Aragon", href: "/#manufacturing" },
      { label: "Certificación", href: "/#quality" },
      { label: "Nosotros", href: "/#about" },
      { label: "Contacto", href: "/#contact" },
    ],
  },
  {
    title: "Atención y Tienda",
    links: [
      { label: "Proyectos B2B / HORECA", href: "/#contact" },
      { label: "Buscar Productos", href: "/search" },
      { label: "Carrito", href: "/cart" },
      { label: "Mi Cuenta", href: "/account" },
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
            <Link href="/" className="inline-flex items-center gap-3" aria-label="Quavite — inicio">
              <Image
                src={site.logo}
                alt=""
                width={56}
                height={56}
                loading="lazy"
                decoding="async"
                className="size-12 sm:size-14"
              />
              <span className="display-s">Quavite</span>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-bone/70">
              Purificadores de grifo y cartuchos multietapa Geyser Aragon con envío nacional y Pago Contra Entrega.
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
              <Link href="/products" className="btn btn-light w-full md:w-auto">
                Comprar Purificadores
              </Link>
              <Link href="/#contact" className="btn btn-ghost-light w-full md:w-auto">
                Hablar con Ingeniería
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
          className="pointer-events-none mt-16 select-none whitespace-nowrap font-[family-name:var(--font-display)] text-[19vw] font-semibold leading-[0.8] tracking-[-0.06em] text-bone/[0.06] sm:mt-20 md:text-[15vw]"
        >
          Quavite
        </p>

        <div className="mt-8 flex flex-col gap-5 border-t border-line-dark pt-7 text-xs text-bone/50 sm:text-sm md:flex-row md:items-center md:justify-between">
          <p>© Quavite. Todos los derechos reservados.</p>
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
