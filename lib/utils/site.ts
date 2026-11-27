/** Configuración central del sitio — SAMBA PET. */
const OFFICIAL_SAMBA_PET_WHATSAPP_PHONE = "573155894782";
const rawEnvWhatsapp = (process.env.NEXT_PUBLIC_WHATSAPP_PHONE ?? "").replace(/\D/g, "");
export const whatsappPhone =
  rawEnvWhatsapp && rawEnvWhatsapp !== "573000000000"
    ? rawEnvWhatsapp
    : OFFICIAL_SAMBA_PET_WHATSAPP_PHONE;
const whatsappDefaultText = encodeURIComponent(
  "Hola, Samba Pet. Quiero asesoría sobre sus productos para perros",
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
  name: "Samba Pet",
  shortName: "Samba Pet",
  legalName: process.env.NEXT_PUBLIC_COMPANY_LEGAL_NAME?.trim() || "SAMBA PET S.A.S.",
  nit: process.env.NEXT_PUBLIC_COMPANY_NIT?.trim() || "901.782.450-3",
  description:
    "SAMBA PET S.A.S. es una empresa industrial colombiana que fabrica y comercializa productos para perros: galletas horneadas de hígado, alimento seco balanceado y accesorios dispensadores herméticos con envíos al detal y por volumen en toda Colombia.",
  url: resolveSiteUrl(),
  logo: "/brand/logo.png",
  ogImage: "/og-image.jpg",
  accountUrl: process.env.NEXT_PUBLIC_SHOPIFY_ACCOUNT_URL ?? "",
  whatsappUrl: `https://wa.me/${whatsappPhone}?text=${whatsappDefaultText}`,
  social: [
    {
      label: "Instagram",
      handle: "@sambapetcolombia",
      href: "https://www.instagram.com/sambapetcolombia/",
      platform: "instagram",
      followers: "Cuenta Oficial Samba Pet",
      badge: "Nutrición, snacks horneados y productos para perros",
    },
    {
      label: "Facebook",
      handle: "Samba Pet Colombia",
      href: "https://www.facebook.com/sambapetcolombia",
      platform: "facebook",
      followers: "Comunidad Oficial Samba Pet",
      badge: "Bienestar canino, alimentación y distribuidores",
    },
    {
      label: "TikTok",
      handle: "@sambapetcolombia",
      href: "https://www.tiktok.com/@sambapetcolombia",
      platform: "tiktok",
      followers: "Canal Oficial",
      badge: "Recetas en planta, entrenamiento y premios para perros",
    },
  ],
  nav: [
    { label: "Encuentra su alimento", href: "/products#encuentra-su-alimento" },
    { label: "Reseñas", href: "#resenas" },
    { label: "Ser distribuidor", href: "/distribuidores#formulario-distribuidor" },
  ],
} as const;

export function absoluteUrl(path = "/"): string {
  return `${site.url}${path.startsWith("/") ? path : `/${path}`}`;
}
