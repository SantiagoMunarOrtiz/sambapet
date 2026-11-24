/** Configuración central del sitio — VIDECOL. */
const OFFICIAL_VIDECOL_WHATSAPP_PHONE = "573155894782"; // +57 315 589 4782
const rawEnvWhatsapp = (process.env.NEXT_PUBLIC_WHATSAPP_PHONE ?? "").replace(/\D/g, "");
export const whatsappPhone =
  rawEnvWhatsapp && rawEnvWhatsapp !== "573000000000"
    ? rawEnvWhatsapp
    : OFFICIAL_VIDECOL_WHATSAPP_PHONE;
const whatsappDefaultText = encodeURIComponent(
  "Hola, VIDECOL. Quiero saber si este filtro sirve para mi grifo",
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
  name: "VIDECOL",
  shortName: "VIDECOL",
  legalName: "VIDECOL PRODUCTOS ECOLÓGICOS SAS",
  nit: "901.674.642",
  description:
    "VIDECOL PRODUCTOS ECOLÓGICOS SAS distribuye sistemas de filtración de agua y cartuchos Geyser Aragon, junto con su línea de productos ecológicos y 100% compostables (vasos, contenedores de bagazo, cubiertos y bolsas biodegradables) en toda Colombia.",
  url: resolveSiteUrl(),
  logo: "/brand/logo-videcol.png",
  ogImage: "/brand/logo-videcol.png",
  accountUrl: process.env.NEXT_PUBLIC_SHOPIFY_ACCOUNT_URL ?? "",
  whatsappUrl: `https://wa.me/${whatsappPhone}?text=${whatsappDefaultText}`,
  social: [
    {
      label: "Instagram",
      handle: "@videcolproductosecologicos",
      href: "https://www.instagram.com/videcolproductosecologicos/",
      platform: "instagram",
      followers: "Cuenta Oficial VIDECOL",
      badge: "Productos ecológicos y purificación de agua",
    },
    {
      label: "Facebook",
      handle: "VIDECOL Productos Ecológicos",
      href: "https://www.facebook.com/profile.php?id=100064204981543&locale=es_LA",
      platform: "facebook",
      followers: "Comunidad Oficial VIDECOL",
      badge: "Sostenibilidad, filtros y compostables",
    },
    {
      label: "TikTok",
      handle: "@videcolproductosecologicos (Próximamente)",
      href: "https://www.tiktok.com/",
      platform: "tiktok",
      followers: "Próximamente",
      badge: "Demostraciones reales y compostabilidad",
    },
  ],
  nav: [
    { label: "Filtros de agua", href: "/products?linea=WATER_FILTERS" },
    { label: "Desechables ecológicos", href: "/products?linea=ECOLOGICAL_PRODUCTS" },
    { label: "Catálogo", href: "/products" },
    { label: "Rastrear Pedido", href: "/rastrear" },
    { label: "Reseñas", href: "/resenas" },
    { label: "Ser Distribuidores", href: "/distribuidores" },
  ],
} as const;

export function absoluteUrl(path = "/"): string {
  return `${site.url}${path.startsWith("/") ? path : `/${path}`}`;
}
