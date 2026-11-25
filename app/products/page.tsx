import type { Metadata } from "next";
import Link from "next/link";
import { CatalogExplorerClient } from "@/components/products/CatalogExplorerClient";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { getProducts } from "@/lib/shopify";
import { absoluteUrl, site } from "@/lib/utils/site";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Catálogo Oficial · Filtros de Agua y Productos Ecológicos Compostables",
  description:
    "Explora el catálogo oficial de VIDECOL: filtros de agua de grifo, cartuchos originales Geyser Aragon y productos ecológicos 100% compostables (bolsas, vasos, contenedores y cubiertos).",
  alternates: { canonical: "/products" },
  openGraph: {
    title: "Catálogo Oficial · VIDECOL",
    description:
      "Filtros de agua Geyser Aragon y productos ecológicos 100% compostables VIDECOL en Colombia.",
    url: "/products",
    images: [{ url: site.ogImage, width: 1200, height: 630, alt: "Catálogo Oficial VIDECOL" }],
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

  const activeLine =
    resolvedParams.linea === "WATER_FILTERS" ||
    resolvedParams.linea === "ECOLOGICAL_PRODUCTS"
      ? resolvedParams.linea
      : "ALL";
  const activeCategory = resolvedParams.categoria?.trim() || "ALL";

  const lineFilteredProducts =
    activeLine === "WATER_FILTERS"
      ? products.filter((p) => (p.businessLine ?? "WATER_FILTERS") === "WATER_FILTERS")
      : activeLine === "ECOLOGICAL_PRODUCTS"
        ? products.filter((p) => p.businessLine === "ECOLOGICAL_PRODUCTS")
        : products;

  const displayedProducts =
    activeCategory === "ALL"
      ? lineFilteredProducts
      : lineFilteredProducts.filter(
          (p) => (p.category ?? p.productType) === activeCategory,
        );

  const isBagView =
    activeCategory.toLowerCase().includes("bolsa") ||
    (displayedProducts.length === 1 &&
      displayedProducts[0]?.handle === "bolsas-biodegradables-compostables-fecula-maiz");

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Productos", item: absoluteUrl("/products") },
    ],
  };

  return (
    <div className="bg-bone pt-[calc(var(--header-h)+1.25rem)] text-ink sm:pt-[calc(var(--header-h)+1.75rem)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c"),
        }}
      />
      <div className="container-x pb-16 sm:pb-20">
        <nav aria-label="Ruta de navegación" className="text-xs text-mute">
          <ol className="flex items-center gap-2">
            <li>
              <Link href="/" className="hover:text-[#047857]">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="font-semibold text-[#047857]">
              Catálogo VIDECOL
            </li>
          </ol>
        </nav>

        <CatalogExplorerClient
          key={`${activeLine}-${activeCategory}`}
          products={products}
          initialLine={activeLine}
          initialCategory={activeCategory}
        />
      </div>

      <ReviewsSection
        key={`${activeLine}-${activeCategory}`}
        defaultBusinessLine={activeLine}
        defaultCategory={activeCategory}
        defaultProductHandle={
          isBagView
            ? "bolsas-biodegradables-compostables-fecula-maiz"
            : displayedProducts.length === 1
              ? displayedProducts[0].handle
              : "all"
        }
        strictProductIsolation={isBagView || displayedProducts.length === 1}
        productTitleContext={
          isBagView
            ? "Bolsas Biodegradables y Compostables en Fécula de Maíz (Rollo x 100)"
            : displayedProducts.length === 1
              ? displayedProducts[0].title
              : undefined
        }
      />
    </div>
  );
}
