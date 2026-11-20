/** Configuración central del sitio — Quavite. */
const whatsappPhone = process.env.NEXT_PUBLIC_WHATSAPP_PHONE ?? "573000000000";
const whatsappDefaultText = encodeURIComponent(
  "Hola Quavite, me gustaría recibir asesoría sobre sus purificadores de agua de grifo y cartuchos Aragon.",
);

function resolveSiteUrl(): string {
  const raw = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : "") ||
    "http://localhost:3000"
  ).replace(/\/$/, "");

  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(withProto).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export const site = {
  name: "Quavite",
  shortName: "Quavite",
  description:
    "Quavite diseña y distribuye sistemas avanzados de filtración y purificación de agua con tecnología multietapa Geyser Aragon y acabados en cromo quirúrgico y titanio mate para el hogar y la industria.",
  url: resolveSiteUrl(),
  logo: "/brand/logo.png?v=quavite-real",
  ogImage: "/og-image.jpg",
  accountUrl: process.env.NEXT_PUBLIC_SHOPIFY_ACCOUNT_URL ?? "",
  whatsappUrl: `https://wa.me/${whatsappPhone}?text=${whatsappDefaultText}`,
  social: [
    {
      label: "Instagram",
      handle: "@quavite",
      href: "https://www.instagram.com/",
      platform: "instagram",
      followers: "+18.4K seguidores",
      badge: "Pruebas de pureza e instalación",
    },
    {
      label: "Facebook",
      handle: "Quavite Oficial",
      href: "https://www.facebook.com/",
      platform: "facebook",
      followers: "+11.6K miembros",
      badge: "Comunidad de bienestar e hidratación",
    },
    {
      label: "TikTok",
      handle: "@quavite",
      href: "https://www.tiktok.com/",
      platform: "tiktok",
      followers: "+31.2K likes",
      badge: "Ingeniería hidráulica en 3D",
    },
  ],
  nav: [
    { label: "Filtros de agua", href: "/products?linea=WATER_FILTERS" },
    { label: "Productos ecológicos", href: "/products?linea=ECOLOGICAL_PRODUCTS" },
    { label: "Catálogo", href: "/products" },
    { label: "Rastrear Pedido", href: "/rastrear" },
    { label: "Reseñas", href: "/#reviews" },
    { label: "Contacto B2B", href: "/#contact" },
  ],
} as const;

export function absoluteUrl(path = "/"): string {
  return `${site.url}${path.startsWith("/") ? path : `/${path}`}`;
}
