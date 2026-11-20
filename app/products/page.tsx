import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/products/ProductCard";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { Reveal } from "@/components/ui/Reveal";
import { getCollections, getProducts } from "@/lib/shopify";
import { absoluteUrl, site } from "@/lib/utils/site";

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
  const [products, collections, resolvedParams] = await Promise.all([
    getProducts({ first: 48 }),
    getCollections(),
    searchParams,
  ]);

  const activeLine =
    resolvedParams.linea === "WATER_FILTERS" ||
    resolvedParams.linea === "ECOLOGICAL_PRODUCTS"
      ? resolvedParams.linea
      : "ALL";
  const activeCategory = resolvedParams.categoria?.trim() || "ALL";

  const waterFilterProducts = products.filter(
    (p) => (p.businessLine ?? "WATER_FILTERS") === "WATER_FILTERS",
  );
  const ecologicalProducts = products.filter(
    (p) => p.businessLine === "ECOLOGICAL_PRODUCTS",
  );

  const lineFilteredProducts =
    activeLine === "WATER_FILTERS"
      ? waterFilterProducts
      : activeLine === "ECOLOGICAL_PRODUCTS"
        ? ecologicalProducts
        : products;

  const availableCategories = Array.from(
    new Set(
      lineFilteredProducts
        .map((p) => p.category ?? p.productType)
        .filter(Boolean),
    ),
  );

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

  const relevantCollections = collections.filter((c) => {
    if (activeLine === "WATER_FILTERS") {
      return c.handle === "faucet-systems" || c.handle === "replacement-cartridges";
    }
    if (activeLine === "ECOLOGICAL_PRODUCTS") {
      return c.handle === "ecological-products" || c.handle === "compostable-bags";
    }
    return true;
  });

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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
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

        {/* Encabezado Compacto + Barra Única Consolidada de Filtros */}
        <Reveal className="mt-3 rounded-2xl border border-[#047857]/20 bg-white p-4 shadow-2xs sm:mt-4 sm:p-5">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p data-reveal className="eyebrow text-[#047857]">
                  VIDECOL · Catálogo Oficial
                </p>
                <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                  🚚 Envío gratis pagando en línea. Contraentrega con costo de envío informado antes de confirmar.
                </span>
              </div>
              <h1 data-reveal className="display-m mt-1 text-ink">
                {isBagView
                  ? "Bolsas Biodegradables y Compostables"
                  : activeLine === "WATER_FILTERS"
                    ? "Filtros de Agua y Cartuchos"
                    : activeLine === "ECOLOGICAL_PRODUCTS"
                      ? "Productos Ecológicos y Compostables"
                      : "Catálogo Oficial VIDECOL"}
              </h1>
              <p data-reveal className="mt-1 max-w-2xl text-xs text-mute sm:text-sm">
                {isBagView
                  ? "Bolsas 100% biodegradables y compostables fabricadas a base de fécula de maíz certificadas ASTM D6400 / EN 13432."
                  : activeLine === "WATER_FILTERS"
                    ? "Purificadores de grifo en cromo quirúrgico y titanio mate con cartuchos originales Geyser Aragon de 3.000 L."
                    : activeLine === "ECOLOGICAL_PRODUCTS"
                      ? "Vasos, platos, contenedores en bagazo de caña, cubiertos CPLA y bolsas 100% biodegradables y compostables."
                      : "Selecciona una línea de negocio o categoría para explorar nuestros productos."}
              </p>
            </div>

            {/* Selector Principal de Línea de Negocio */}
            <div data-reveal className="flex flex-wrap items-center gap-2">
              <Link
                href="/products"
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                  activeLine === "ALL"
                    ? "border-[#047857] bg-[#047857] text-white shadow-2xs"
                    : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
                }`}
              >
                Todas las líneas ({products.length})
              </Link>
              <Link
                href="/products?linea=WATER_FILTERS"
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                  activeLine === "WATER_FILTERS"
                    ? "border-[#047857] bg-[#047857] text-white shadow-2xs"
                    : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
                }`}
              >
                💧 Filtros de agua ({waterFilterProducts.length})
              </Link>
              <Link
                href="/products?linea=ECOLOGICAL_PRODUCTS"
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                  activeLine === "ECOLOGICAL_PRODUCTS"
                    ? "border-[#047857] bg-[#047857] text-white shadow-2xs"
                    : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
                }`}
              >
                🌱 Productos ecológicos ({ecologicalProducts.length})
              </Link>
            </div>
          </div>

          {/* Fila Consolidada de Categorías (Sin duplicación de filas) */}
          <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto border-t border-line pt-3">
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-mute">
              Categoría:
            </span>
            <Link
              href={activeLine === "ALL" ? "/products" : `/products?linea=${activeLine}`}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeCategory === "ALL"
                  ? "border-[#047857] bg-[#047857] text-white"
                  : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
              }`}
            >
              Todas ({lineFilteredProducts.length})
            </Link>
            {availableCategories.map((cat) => {
              const href =
                activeLine === "ALL"
                  ? `/products?categoria=${encodeURIComponent(cat)}`
                  : `/products?linea=${activeLine}&categoria=${encodeURIComponent(cat)}`;
              return (
                <Link
                  key={cat}
                  href={href}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeCategory === cat
                      ? "border-[#047857] bg-[#047857] text-white"
                      : "border-[#047857]/30 bg-[#ECFDF5] text-[#047857] hover:border-[#065F46] hover:bg-[#D1FAE5]"
                  }`}
                >
                  {cat}
                </Link>
              );
            })}
          </div>
        </Reveal>

        {displayedProducts.length === 0 ? (
          <div className="py-16 text-center">
            <p className="display-s text-ink">No hay productos en esta categoría.</p>
            <p className="mt-2 text-sm text-mute">Selecciona otra línea de negocio o categoría.</p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-6 sm:mt-8 md:grid-cols-2 md:gap-7 lg:grid-cols-3">
            {displayedProducts.map((product, index) => (
              <ProductCard key={product.id} product={product} priority={index < 3} />
            ))}
          </div>
        )}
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
