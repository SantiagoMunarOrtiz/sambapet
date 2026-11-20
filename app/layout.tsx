import type { Metadata, Viewport } from "next";
import { Geist, Inter_Tight } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { CartProvider } from "@/components/cart/CartProvider";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { Header } from "@/components/navigation/Header";
import { Footer } from "@/components/footer/Footer";
import { ShopifyAnalytics } from "@/components/layout/ShopifyAnalytics";
import { WhatsAppFloat } from "@/components/ui/WhatsAppFloat";
import { absoluteUrl, site } from "@/lib/utils/site";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });
const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: "Quavite — Sistemas de Filtración y Purificación Avanzada de Agua",
    template: "%s · Quavite",
  },
  description: site.description,
  applicationName: site.name,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_CO",
    siteName: site.name,
    url: "/",
    title: "Quavite — Pureza Molecular en Cada Gota",
    description: site.description,
    images: [
      {
        url: site.ogImage,
        width: 1200,
        height: 630,
        alt: "Sistema de filtración de agua Quavite Chrome Pro con núcleo microporoso Aragon",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Quavite — Pureza Molecular en Cada Gota",
    description: site.description,
    images: [site.ogImage],
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } },
  icons: { icon: "/brand/icon-512.png", apple: "/brand/apple-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#080D13",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/** Set before first paint: enables reveal start-states only when JS runs and motion is allowed. */
const motionScript = `try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('motion-ok')}catch(e){}`;

/** Organization data limited to verified facts (name, logo, URL). */
const organizationLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: site.name,
  url: site.url,
  logo: absoluteUrl(site.logo),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${geist.variable} ${interTight.variable} w-full max-w-full overflow-x-hidden antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: motionScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationLd) }}
        />
      </head>
      <body className="min-h-dvh w-full max-w-full overflow-x-hidden">
        <CartProvider>
          <Suspense fallback={<div className="fixed inset-x-0 top-0 z-50 h-[var(--header-h)]" />}>
            <Header />
          </Suspense>
          <main id="main" className="w-full max-w-full overflow-x-hidden">{children}</main>
          <Footer />
          <WhatsAppFloat />
          <CartDrawer />
          <Suspense fallback={null}>
            <ShopifyAnalytics />
          </Suspense>
        </CartProvider>
      </body>
    </html>
  );
}
