import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublishedReviewsAction } from "@/app/actions/commerce";
import { ProductCard } from "@/components/products/ProductCard";
import { ProductDetailInteractive } from "@/components/products/ProductDetailInteractive";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { getProductRatingSummary } from "@/lib/reviews/data";
import { getProduct, getProducts } from "@/lib/shopify";
import { stripHtml, truncate } from "@/lib/utils";
import { absoluteUrl, site } from "@/lib/utils/site";

type Props = {
  params: Promise<{ handle: string }>;
};

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const product = await getProduct(handle);
  if (!product) {
    return { title: "Producto No Encontrado" };
  }

  const title = product.seo.title ?? product.title;
  const description =
    product.seo.description ?? truncate(stripHtml(product.description || site.description), 155);
  const ogImage = product.featuredImage?.url ?? site.ogImage;

  return {
    title,
    description,
    alternates: { canonical: `/products/${product.handle}` },
    openGraph: {
      type: "website",
      title: `${title} · ${site.name}`,
      description,
      url: `/products/${product.handle}`,
      images: [{ url: ogImage, alt: product.featuredImage?.altText ?? product.title }],
    },
  };
}

async function ProductDetailContent({ params }: Props) {
  const { handle } = await params;
  const [allProducts, productReviewsData] = await Promise.all([
    getProducts({ first: 40 }),
    getPublishedReviewsAction({ productHandle: handle, verifiedOnly: true }),
  ]);
  const product =
    allProducts.find((p) => p.handle === handle) ?? (await getProduct(handle));

  if (!product) notFound();

  const isEcological = product.businessLine === "ECOLOGICAL_PRODUCTS";
  const businessLineLabel = product.category || "Productos para Perros";
  const businessLineHref = product.category
    ? `/products?categoria=${encodeURIComponent(product.category)}`
    : "/products";

  const related = allProducts
    .filter((p) => p.handle !== product.handle)
    .slice(0, 3);

  const crossSellProduct = related[0] ?? null;

  const firstVariant = product.variants[0];
  const ratingSummary = getProductRatingSummary(product.handle, {
    rating: productReviewsData.averageRating,
    count: productReviewsData.totalCount,
    verifiedCount: productReviewsData.verifiedCount,
  });
  const productReviews = productReviewsData.reviews;

  const cardBg = product.cardConfig?.backgroundColor || "#FFF8F0";

  const productLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: stripHtml(product.description),
    image: product.images.map((img) =>
      img.url.startsWith("http") ? img.url : absoluteUrl(img.url),
    ),
    brand: {
      "@type": "Brand",
      name: site.name,
    },
    ...(ratingSummary.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: String(ratingSummary.rating),
            reviewCount: String(ratingSummary.count),
            bestRating: "5",
            worstRating: "1",
          },
          review: productReviews.map((r) => ({
            "@type": "Review",
            author: { "@type": "Person", name: r.customerDisplayName },
            reviewBody: r.comment,
            name: r.title,
            reviewRating: {
              "@type": "Rating",
              ratingValue: String(r.rating),
              bestRating: "5",
            },
          })),
        }
      : {}),
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: product.priceRange.minVariantPrice.currencyCode,
      lowPrice: product.priceRange.minVariantPrice.amount,
      highPrice: product.priceRange.maxVariantPrice.amount,
      offerCount: product.variants.length,
      availability: product.availableForSale
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      url: absoluteUrl(`/products/${product.handle}`),
      ...(firstVariant ? { sku: firstVariant.sku ?? firstVariant.id } : {}),
    },
  };

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: absoluteUrl("/") },
      {
        "@type": "ListItem",
        position: 2,
        name: "Productos para perros",
        item: absoluteUrl("/products"),
      },
      {
        "@type": "ListItem",
        position: 3,
        name: product.title,
        item: absoluteUrl(`/products/${product.handle}`),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(productLd).replace(/</g, "\\u003c"),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c"),
        }}
      />

      <div className="container-x">
        <nav aria-label="Ruta de navegación" className="text-xs text-[#273447]">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/" className="hover:text-[#192B46]">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>
              <Link href="/products" className="hover:text-[#192B46]">
                Productos para perros
              </Link>
            </li>
            {product.category && (
              <>
                <li aria-hidden>/</li>
                <li>
                  <Link
                    href={businessLineHref}
                    className="hover:text-[#192B46]"
                  >
                    {product.category}
                  </Link>
                </li>
              </>
            )}
            <li aria-hidden>/</li>
            <li aria-current="page" className="font-semibold text-[#192B46]">
              {product.title}
            </li>
          </ol>
        </nav>

        <ProductDetailInteractive
          product={product}
          lineProducts={allProducts}
          businessLineLabel={businessLineLabel}
          isEcological={isEcological}
          cardBg={cardBg}
          ratingSummary={ratingSummary}
          crossSellProduct={crossSellProduct}
        >
          <div
            className="prose prose-sm mt-8 max-w-none border-t border-line pt-6 text-sm leading-relaxed text-[#273447]"
            dangerouslySetInnerHTML={{
              __html: product.descriptionHtml || `<p>${product.description}</p>`,
            }}
          />

          {/* Bloque Documentado de Guía de Tallas Caninas (cm y kg) y Contenido por Caja */}
          <div
            id="guia-medicion"
            className="mt-8 space-y-4 rounded-2xl border border-[#192B46]/15 bg-white p-5 shadow-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <span className="rounded-full bg-[#FFF8F0] px-3 py-1 font-mono text-[11px] font-bold text-[#B94417]">
                Guía de Medición Canina (cm / kg) y Presentaciones · Samba Pet
              </span>
              <Link
                href="/#guia-tallas-perros"
                className="text-xs font-bold text-[#B94417] underline hover:text-[#192B46]"
              >
                Abrir calculadora interactiva de tallas →
              </Link>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-[#FFF8F0] p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#192B46]">
                  1. ¿Qué medir en tu perro y en qué unidad?
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#273447]">
                  Usa una cinta métrica en <strong>centímetros (cm)</strong> para medir el{" "}
                  <strong>contorno de pecho</strong> detrás de las patas delanteras, el{" "}
                  <strong>contorno de cuello</strong> y la <strong>altura a la cruz / largo de lomo</strong>, y verifica su{" "}
                  <strong>peso corporal en kilogramos (kg)</strong>.
                </p>
              </div>

              <div className="rounded-xl border border-line bg-[#FFF8F0] p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#192B46]">
                  2. Unidades por Caja y Equivalencia de Stock
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#273447]">
                  Cada variante indica cuántas unidades incluye. Si eliges la presentación por{" "}
                  <strong>Caja Mayorista</strong>, el pedido contiene el número exacto de unidades selladas (10, 12 o 20 uds) y descuenta del mismo inventario físico de planta.
                </p>
              </div>
            </div>
          </div>

          {/* Acordeones Documentados del Producto (Materiales, Cuidados, Advertencias y Garantía) */}
          <div className="mt-8 divide-y divide-line border-y border-line text-sm">
            {product.ingredients && (
              <details className="group py-4" open>
                <summary className="flex cursor-pointer list-none items-center justify-between font-bold text-[#192B46]">
                  <span>1. Materiales, Ingredientes y Dimensiones Reales</span>
                  <span className="transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-[#273447]">{product.ingredients}</p>
              </details>
            )}

            {product.feedingGuide && (
              <details className="group py-4" open>
                <summary className="flex cursor-pointer list-none items-center justify-between font-bold text-[#192B46]">
                  <span>2. Guía de Tallas (cm / kg), Ración Diaria y Cuidados</span>
                  <span className="transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-[#273447]">{product.feedingGuide}</p>
              </details>
            )}

            {product.additionalInfo && (
              <details className="group py-4" open>
                <summary className="flex cursor-pointer list-none items-center justify-between font-bold text-[#192B46]">
                  <span>3. Unidades por Caja, Presentaciones y Advertencias</span>
                  <span className="transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-[#273447]">{product.additionalInfo}</p>
              </details>
            )}

            <details className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between font-bold text-[#192B46]">
                <span>4. Garantía Oficial Documentada y Cotización por Volumen</span>
                <span className="transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 leading-relaxed text-[#273447]">
                Fabricado y comercializado directamente por <strong>{site.legalName} (NIT {site.nit})</strong> con garantía de sellado hermético, inocuidad de lote y trazabilidad desde nuestra planta industrial. Si compras para una clínica veterinaria, pet shop o distribuidora, puedes{" "}
                <Link href="/distribuidores" className="font-bold text-[#B94417] underline hover:text-[#192B46]">
                  Cotizar por volumen aquí
                </Link>
                .
              </p>
            </details>
          </div>
        </ProductDetailInteractive>
      </div>

      {/* Reseñas aisladas estrictamente a este SKU (inicia en 0 reseñas para SKUs nuevos) */}
      <div className="mt-20">
        <ReviewsSection
          defaultProductHandle={product.handle}
          defaultBusinessLine={product.businessLine ?? "WATER_FILTERS"}
          strictProductIsolation
          productTitleContext={product.title}
        />
      </div>

      {related.length > 0 && (
        <div className="container-x">
          <section
            aria-labelledby="related-heading"
            className="mt-16 border-t border-line pt-14 sm:mt-20 sm:pt-16"
          >
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="eyebrow text-[#B94417]">Más Productos para Perros · Samba Pet</p>
                <h2 id="related-heading" className="display-m mt-2 text-[#192B46]">
                  Completa la Nutrición y Paseo de tu Perro
                </h2>
              </div>
              <Link
                href="/products"
                className="link-underline text-sm font-semibold text-[#192B46]"
              >
                Ver productos para perros
              </Link>
            </div>

            <div className="mt-8 grid items-stretch gap-8 sm:mt-10 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <div key={item.id} className="flex h-full w-full">
                  <ProductCard product={item} />
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

export default async function ProductDetailPage(props: Props) {
  return (
    <div className="bg-[#FFF8F0] pb-28 pt-[var(--header-h)] text-[#192B46] sm:pb-24 md:pb-32 md:pt-[calc(var(--header-h)+2rem)]">
      <div className="pt-3 md:pt-0">
        <ProductDetailContent {...props} />
      </div>
    </div>
  );
}
