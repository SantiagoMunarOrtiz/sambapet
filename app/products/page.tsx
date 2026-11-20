import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/products/ProductCard";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { Reveal } from "@/components/ui/Reveal";
import { getCollections, getProducts } from "@/lib/shopify";
import { absoluteUrl, site } from "@/lib/utils/site";

export const metadata: Metadata = {
  title: "Purificadores de Agua, Sistemas de Grifo y Cartuchos Aragon",
  description:
    "Explora el catálogo de Quavite: purificadores de grifo Chrome Pro y Titanium Matte, kits familiares y cartuchos de recambio Aragon de 5 etapas.",
  alternates: { canonical: "/products" },
  openGraph: {
    title: "Productos · Quavite",
    description:
      "Explora el catálogo de Quavite: sistemas de filtración de grifo y cartuchos purificadores Aragon.",
    url: "/products",
    images: [{ url: site.ogImage, width: 1200, height: 630, alt: "Línea de purificadores de agua Quavite" }],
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

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Productos", item: absoluteUrl("/products") },
    ],
  };

  return (
    <div className="bg-bone pt-[calc(var(--header-h)+2.5rem)] text-ink sm:pt-[calc(var(--header-h)+3.5rem)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />
      <div className="container-x pb-20 sm:pb-24">
        <nav aria-label="Ruta de navegación" className="text-xs text-mute">
          <ol className="flex items-center gap-2">
            <li>
              <Link href="/" className="hover:text-ink">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-ink">
              Productos
            </li>
          </ol>
        </nav>

        <Reveal className="mt-5 flex flex-col justify-between gap-5 border-b border-line pb-8 sm:mt-6 sm:pb-10 lg:flex-row lg:items-end">
          <div>
            <p data-reveal className="eyebrow text-[#047857]">
              VIDECOL PRODUCTOS ECOLÓGICOS SAS · Catálogo Oficial
            </p>
            <h1 data-reveal className="display-l mt-2 text-ink sm:mt-3">
              {activeLine === "WATER_FILTERS"
                ? "Filtros de Agua y Cartuchos"
                : activeLine === "ECOLOGICAL_PRODUCTS"
                  ? "Productos Ecológicos y Compostables"
                  : "Catálogo Completo VIDECOL"}
            </h1>
            <p data-reveal className="lede mt-2.5 text-mute sm:mt-3">
              {activeLine === "WATER_FILTERS"
                ? "Purificadores de grifo en cromo quirúrgico y titanio mate con cartuchos originales Aragon de 3.000 L."
                : activeLine === "ECOLOGICAL_PRODUCTS"
                  ? "Vasos, platos, contenedores en bagazo de caña, cubiertos CPLA y bolsas 100% biodegradables y compostables."
                  : "Combina en un mismo pedido filtros de agua Quavite y productos ecológicos compostables VIDECOL."}
            </p>
          </div>

          {/* Navegación por Línea de Negocio */}
          <div data-reveal className="flex flex-wrap items-center gap-2">
            <Link
              href="/products"
              className={`rounded-full border px-4 py-2 text-xs font-bold transition-colors ${
                activeLine === "ALL"
                  ? "border-[#047857] bg-[#047857] text-white"
                  : "border-line bg-white text-ink hover:border-emerald-700"
              }`}
            >
              Todas las Líneas ({products.length})
            </Link>
            <Link
              href="/products?linea=WATER_FILTERS"
              className={`rounded-full border px-4 py-2 text-xs font-bold transition-colors ${
                activeLine === "WATER_FILTERS"
                  ? "border-[#047857] bg-[#047857] text-white"
                  : "border-line bg-white text-ink hover:border-emerald-700"
              }`}
            >
              💧 Filtros de agua ({waterFilterProducts.length})
            </Link>
            <Link
              href="/products?linea=ECOLOGICAL_PRODUCTS"
              className={`rounded-full border px-4 py-2 text-xs font-bold transition-colors ${
                activeLine === "ECOLOGICAL_PRODUCTS"
                  ? "border-[#047857] bg-[#047857] text-white"
                  : "border-line bg-white text-ink hover:border-emerald-700"
              }`}
            >
              🌱 Productos ecológicos ({ecologicalProducts.length})
            </Link>
          </div>
        </Reveal>

        {/* Sub-filtro por Categoría independiente de la Línea de Negocio */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-1">
            <Link
              href={activeLine === "ALL" ? "/products" : `/products?linea=${activeLine}`}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeCategory === "ALL"
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-white text-ink hover:border-ink"
              }`}
            >
              Todas las categorías ({lineFilteredProducts.length})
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
                  className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    activeCategory === cat
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-white text-ink hover:border-ink"
                  }`}
                >
                  {cat}
                </Link>
              );
            })}
          </div>

          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-1">
            {collections.map((c) => (
              <Link
                key={c.id}
                href={`/collections/${c.handle}`}
                className="shrink-0 rounded-full border border-line bg-bone-2 px-3 py-1 text-[11px] font-medium text-mute transition-colors hover:border-ink hover:text-ink"
              >
                {c.title}
              </Link>
            ))}
          </div>
        </div>

        <div className="mt-6 h-auto w-full rounded-2xl border border-emerald-600/30 bg-emerald-600/8 p-5 md:mt-8 md:rounded-3xl md:p-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/15 px-3 py-0.5 text-xs font-bold text-emerald-900">
                📦 PEDIDOS MIXTOS & PAGO CONTRA ENTREGA EN TODA COLOMBIA
              </span>
              <h2 className="display-s mt-2 text-ink">
                Combina Filtros de Agua y Productos Ecológicos en un Solo Envío.
              </h2>
              <p className="mt-1 text-xs text-mute sm:text-sm">
                Agrega productos de ambas líneas de negocio a tu carrito y elige <strong>Pago Contra Entrega</strong>, <strong>Wompi</strong> o <strong>Mercado Pago</strong> al finalizar tu compra.
              </p>
            </div>
            <Link
              href="/checkout"
              className="btn w-full shrink-0 bg-[#047857] text-white hover:bg-[#065f46] md:w-auto"
            >
              Ir al Checkout
            </Link>
          </div>
        </div>

        {displayedProducts.length === 0 ? (
          <div className="py-20 text-center">
            <p className="display-s text-ink">No hay productos en esta categoría.</p>
            <p className="mt-2 text-sm text-mute">Selecciona otra línea de negocio o categoría.</p>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-6 md:mt-12 md:grid-cols-2 md:gap-8 lg:grid-cols-3">
            {displayedProducts.map((product, index) => (
              <ProductCard key={product.id} product={product} priority={index < 3} />
            ))}
          </div>
        )}
      </div>

      <ReviewsSection />
    </div>
  );
}
