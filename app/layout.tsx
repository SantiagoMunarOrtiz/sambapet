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
    default: "Samba Pet — Productos, Snacks Horneados y Nutrición Industrial para Perros",
    template: "%s · Samba Pet",
  },
  description: site.description,
  applicationName: site.name,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_CO",
    siteName: site.name,
    url: "/",
    title: "Samba Pet — Productos, Snacks de Hígado y Nutrición para Perros en Colombia",
    description: site.description,
    images: [
      {
        url: site.ogImage,
        width: 1200,
        height: 630,
        alt: "Samba Pet — Galletas de hígado, alimento seco y productos industriales para perros",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Samba Pet — Productos y Nutrición para Perros",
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

/** Organization data limited to verified facts (name, legalName, logo, URL). */
const organizationLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: site.name,
  legalName: site.legalName,
  url: site.url,
  logo: absoluteUrl(site.logo),
  image: absoluteUrl(site.ogImage),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      className={`${geist.variable} ${interTight.variable} w-full max-w-full overflow-x-clip antialiased`}
      suppressHydrationWarning
    >
      <head>
        <link
          rel="preload"
          as="image"
          href="/sequence/mobile/frame_001.webp?v=samba-pet"
          fetchPriority="high"
        />
        <script dangerouslySetInnerHTML={{ __html: motionScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationLd).replace(/</g, "\\u003c"),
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
