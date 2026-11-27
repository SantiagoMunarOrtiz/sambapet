import type { Metadata } from "next";
import Link from "next/link";
import { CatalogExplorerClient } from "@/components/products/CatalogExplorerClient";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { getProducts } from "@/lib/shopify";
import { absoluteUrl, site } from "@/lib/utils/site";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Productos para Perros · Galletas de Hígado, Alimento Seco y Accesorios",
  description:
    "Explora el catálogo confirmado de Samba Pet para perros: galletas horneadas de hígado, alimento seco balanceado y pouches dispensadores de paseo con venta por unidad y por caja mayorista en Colombia.",
  alternates: { canonical: "/products" },
  openGraph: {
    title: "Catálogo Oficial de Productos para Perros · Samba Pet",
    description:
      "Snacks horneados de hígado, alimento seco balanceado y accesorios de paseo para perros en Colombia.",
    url: "/products",
    images: [{ url: site.ogImage, width: 1200, height: 630, alt: "Catálogo Oficial Samba Pet" }],
  },
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ linea?: string; categoria?: string }>;
}) {
  const [products, resolvedParams] = await Promise.all([
    getProducts({ first: 48 }),
    searchParams,
  ]);

  const activeCategory = resolvedParams.categoria?.trim() || "ALL";

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Productos para perros", item: absoluteUrl("/products") },
    ],
  };

  return (
    <div className="bg-[#FFF8F0] pt-[calc(var(--header-h)+1.25rem)] text-[#192B46] sm:pt-[calc(var(--header-h)+1.75rem)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c"),
        }}
      />
      <div className="container-x pb-16 sm:pb-20">
        <nav aria-label="Ruta de navegación" className="text-xs text-[#273447]">
          <ol className="flex items-center gap-2">
            <li>
              <Link href="/" className="hover:text-[#B94417]">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="font-semibold text-[#B94417]">
              Productos para perros · Samba Pet
            </li>
          </ol>
        </nav>

        <CatalogExplorerClient
          key={activeCategory}
          products={products}
          initialCategory={activeCategory}
        />
      </div>

      <ReviewsSection
        key={activeCategory}
        defaultCategory={activeCategory}
        defaultProductHandle="all"
      />
    </div>
  );
}
