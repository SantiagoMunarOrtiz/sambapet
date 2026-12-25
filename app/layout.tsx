import type { Metadata, Viewport } from "next";
import { Geist, Inter_Tight } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { CartProvider } from "@/components/cart/CartProvider";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { Header } from "@/components/navigation/Header";
import { Footer } from "@/components/footer/Footer";
import { ShopifyAnalytics } from "@/components/layout/ShopifyAnalytics";
import { SambaPetExperienceProvider } from "@/components/storefront/SambaPetExperienceProvider";
import { WhatsAppFloat } from "@/components/ui/WhatsAppFloat";
import { absoluteUrl, site } from "@/lib/utils/site";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });
const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: "Samba Pet — Snacks 100 % Naturales y Nutrición Horneada para Perros",
    template: "%s · Samba Pet",
  },
  description: site.description,
  applicationName: site.name,
  manifest: "/manifest.webmanifest",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_CO",
    siteName: site.name,
    url: "/",
    title: "Samba Pet — Snacks 100 % Naturales, Galletas de Hígado y Nutrición para Perros",
    description: site.description,
    images: [
      {
        url: site.ogImage,
        width: 1200,
        height: 630,
        alt: "Samba Pet — Galletas de hígado, alimento seco y snacks 100 % naturales para perros",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Samba Pet — Snacks 100 % Naturales y Nutrición para Perros",
    description: site.description,
    images: [site.ogImage],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
  icons: {
    icon: [
      { url: "/brand/logo.png", type: "image/png" },
      { url: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/brand/apple-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#192B46",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/** Set before first paint: enables reveal start-states only when JS runs and motion is allowed. */
const motionScript = `try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('motion-ok')}catch(e){}`;

/** Official Google Search structured data: Organization + WebSite (SAMBA PET S.A.S. · NIT 901.782.450-3). */
const organizationLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${site.url}/#organization`,
  name: site.name,
  legalName: site.legalName,
  taxID: site.nit,
  url: site.url,
  logo: {
    "@type": "ImageObject",
    url: absoluteUrl(site.logo),
  },
  image: absoluteUrl(site.ogImage),
  address: {
    "@type": "PostalAddress",
    addressLocality: "Bogotá D.C.",
    addressCountry: "CO",
  },
  sameAs: site.social.map((s) => s.href),
};

const websiteLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${site.url}/#website`,
  url: site.url,
  name: site.name,
  publisher: {
    "@id": `${site.url}/#organization`,
  },
  inLanguage: "es-CO",
  potentialAction: {
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${site.url}/search?q={search_term_string}`,
    },
    "query-input": "required name=search_term_string",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      className={`${geist.variable} ${interTight.variable} w-full max-w-full overflow-x-clip antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: motionScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationLd).replace(/</g, "\\u003c"),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(websiteLd).replace(/</g, "\\u003c"),
          }}
        />
      </head>
      <body className="min-h-dvh w-full max-w-full overflow-x-clip [&:has([data-admin-view])_#site-footer]:hidden">
        <CartProvider>
          <SambaPetExperienceProvider>
            <Header />
            <main id="main" className="w-full max-w-full overflow-x-clip">
              {children}
            </main>
            <Footer />
            <WhatsAppFloat />
            <CartDrawer />
            <Suspense fallback={null}>
              <ShopifyAnalytics />
            </Suspense>
          </SambaPetExperienceProvider>
        </CartProvider>
      </body>
    </html>
  );
}
