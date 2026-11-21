import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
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

export async function generateStaticParams() {
  const products = await getProducts({ first: 50 });
  return products.map((p) => ({ handle: p.handle }));
}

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
  const [product, allProducts, productReviewsData] = await Promise.all([
    getProduct(handle),
    getProducts({ first: 40 }),
    getPublishedReviewsAction({ productHandle: handle, verifiedOnly: true }),
  ]);

  if (!product) notFound();

  const isEcological = product.businessLine === "ECOLOGICAL_PRODUCTS";
  const businessLineLabel = isEcological ? "Desechables ecológicos" : "Filtros de agua";
  const businessLineHref = `/products?linea=${product.businessLine ?? "WATER_FILTERS"}`;

  // Strict business-line isolation: related products come ONLY from the same business line
  const lineProducts = allProducts.filter(
    (p) =>
      (p.businessLine ?? "WATER_FILTERS") === (product.businessLine ?? "WATER_FILTERS"),
  );
  const related = lineProducts
    .filter((p) => p.handle !== product.handle)
    .slice(0, 3);

  const crossSellProduct =
    !isEcological && product.handle !== "cartucho-aragon-multietapa"
      ? allProducts.find((p) => p.handle === "cartucho-aragon-multietapa") ?? related[0] ?? null
      : related[0] ?? null;

  const firstVariant = product.variants[0];
  const ratingSummary = getProductRatingSummary(product.handle, {
    rating: productReviewsData.averageRating,
    count: productReviewsData.totalCount,
    verifiedCount: productReviewsData.verifiedCount,
  });
  const productReviews = productReviewsData.reviews;

  const cardBg =
    product.cardConfig?.backgroundColor || (isEcological ? "#ECFDF5" : "#F4F8FB");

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
      name: product.vendor || site.name,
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
      ...(firstVariant ? { sku: firstVariant.id } : {}),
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
        name: businessLineLabel,
        item: absoluteUrl(businessLineHref),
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />

      <div className="container-x">
        <nav aria-label="Ruta de navegación" className="text-xs text-mute">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/" className="hover:text-ink">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>
              <Link href={businessLineHref} className="hover:text-ink">
                {businessLineLabel}
              </Link>
            </li>
            {product.category && (
              <>
                <li aria-hidden>/</li>
                <li>
                  <Link
                    href={`${businessLineHref}&categoria=${encodeURIComponent(product.category)}`}
                    className="hover:text-ink"
                  >
                    {product.category}
                  </Link>
                </li>
              </>
            )}
            <li aria-hidden>/</li>
            <li aria-current="page" className="font-medium text-ink">
              {product.title}
            </li>
          </ol>
        </nav>

        <ProductDetailInteractive
          product={product}
          lineProducts={lineProducts}
          businessLineLabel={businessLineLabel}
          isEcological={isEcological}
          cardBg={cardBg}
          ratingSummary={ratingSummary}
          crossSellProduct={crossSellProduct}
        >
          <div
            className="prose prose-sm mt-8 max-w-none border-t border-line pt-6 text-sm leading-relaxed text-mute"
            dangerouslySetInnerHTML={{
              __html: product.descriptionHtml || `<p>${product.description}</p>`,
            }}
          />

          {/* Acordeones Específicos según la Línea de Negocio del Producto */}
          <div className="mt-8 divide-y divide-line border-y border-line text-sm">
            {product.ingredients && (
              <details className="group py-4" open>
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-ink">
                  <span>
                    {isEcological
                      ? "Composición Material y Biopolímeros"
                      : "Tecnología de Filtración Geyser Aragon"}
                  </span>
                  <span className="transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-mute">{product.ingredients}</p>
              </details>
            )}

            {product.feedingGuide && (
              <details className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-ink">
                  <span>
                    {isEcological
                      ? "Guía de Uso, Conservación y Compostaje"
                      : "Guía de Instalación (3 Minutos) y Mantenimiento"}
                  </span>
                  <span className="transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-mute">{product.feedingGuide}</p>
              </details>
            )}

            {product.additionalInfo && (
              <details className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-ink">
                  <span>
                    {isEcological
                      ? "Resistencia, Capacidad y Presentaciones"
                      : "Capacidad y Rendimiento Certificado"}
                  </span>
                  <span className="transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-mute">{product.additionalInfo}</p>
              </details>
            )}

            <details className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-ink">
                <span>
                  {isEcological
                    ? "Certificación Ecológica y Distribución Mayorista VIDECOL"
                    : "Especificaciones Técnicas y Garantía VIDECOL"}
                </span>
                <span className="transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-mute">
                {isEcological ? (
                  <>
                    Producto de la línea ecológica y compostable de{" "}
                    <strong>VIDECOL PRODUCTOS ECOLÓGICOS SAS</strong>. Si deseas comercializar o adquirir cajas al por mayor para tu negocio, restaurante o supermercado, visita nuestro programa{" "}
                    <Link href="/distribuidores" className="font-semibold text-[#047857] underline hover:text-ink">
                      Ser Distribuidores VIDECOL
                    </Link>
                    .
                  </>
                ) : (
                  <>
                    Distribuido y respaldado por{" "}
                    <strong>VIDECOL PRODUCTOS ECOLÓGICOS SAS</strong> con materiales grado alimenticio libres de BPA, rosca universal metálica y tecnología original Geyser Aragon. Para distribuir esta línea en tu ciudad, conoce nuestro programa{" "}
                    <Link href="/distribuidores" className="font-semibold text-[#047857] underline hover:text-ink">
                      Ser Distribuidores VIDECOL
                    </Link>
                    .
                  </>
                )}
              </p>
            </details>
          </div>
        </ProductDetailInteractive>
      </div>

      {/* Reseñas aisladas estrictamente a este producto */}
      <div className="mt-20">
        <ReviewsSection
          defaultProductHandle={product.handle}
          defaultBusinessLine={product.businessLine ?? "WATER_FILTERS"}
          strictProductIsolation
          productTitleContext={product.title}
          mercadoLibreUrl={
            product.mercadoLibreEnabled !== false ? product.mercadoLibreUrl : null
          }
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
                <p className="eyebrow text-[#047857]">
                  {isEcological
                    ? "Más Productos Ecológicos VIDECOL"
                    : "Más Filtros de Agua y Cartuchos VIDECOL"}
                </p>
                <h2 id="related-heading" className="display-m mt-2 text-ink">
                  {isEcological
                    ? "Explora la Línea Ecológica"
                    : "Explora la Línea de Filtración"}
                </h2>
              </div>
              <Link
                href={businessLineHref}
                className="link-underline text-sm font-medium text-ink"
              >
                Ver toda la línea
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

export default function ProductDetailPage(props: Props) {
  return (
    <div className="bg-bone pb-28 pt-[calc(var(--header-h)+1.75rem)] text-ink sm:pb-24 sm:pt-[calc(var(--header-h)+2.5rem)] md:pb-32 md:pt-[calc(var(--header-h)+3rem)]">
      <Suspense
        fallback={
          <div className="container-x py-16 text-sm text-mute">
            Cargando producto…
          </div>
        }
      >
        <ProductDetailContent {...props} />
      </Suspense>
    </div>
  );
}
