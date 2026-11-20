import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPublishedReviewsAction } from "@/app/actions/commerce";
import { ProductCard } from "@/components/products/ProductCard";
import { ProductPurchaseForm } from "@/components/products/ProductPurchaseForm";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { StarIcon, VerifiedBadgeIcon } from "@/components/ui/Icons";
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
    getPublishedReviewsAction({ productHandle: handle }),
  ]);

  if (!product) notFound();

  const isEcological = product.businessLine === "ECOLOGICAL_PRODUCTS";
  const businessLineLabel = isEcological ? "Productos ecológicos" : "Filtros de agua";
  const businessLineHref = `/products?linea=${product.businessLine ?? "WATER_FILTERS"}`;

  // Strict business-line isolation: related products come ONLY from the same business line
  const related = allProducts
    .filter(
      (p) =>
        p.handle !== product.handle &&
        (p.businessLine ?? "WATER_FILTERS") === (product.businessLine ?? "WATER_FILTERS"),
    )
    .slice(0, 3);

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

        <div className="mt-6 grid items-start gap-10 sm:mt-8 lg:grid-cols-12 lg:gap-16">
          {/* Galería de imágenes cuadrada sin recortes (object-contain) */}
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {product.images.map((img, i) => (
              <div
                key={img.url}
                style={{ backgroundColor: cardBg }}
                className={`relative aspect-square overflow-hidden rounded-2xl border border-emerald-900/12 ${
                  i === 0 && product.images.length === 1 ? "sm:col-span-2 sm:aspect-square max-w-xl mx-auto w-full" : ""
                }`}
              >
                <Image
                  src={img.url}
                  alt={img.altText ?? `${product.title} vista ${i + 1}`}
                  fill
                  priority={i === 0}
                  sizes="(min-width: 1024px) 48vw, 94vw"
                  className="object-contain p-6"
                />
              </div>
            ))}
          </div>

          <div className="lg:sticky lg:top-28 lg:col-span-5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                  isEcological
                    ? "bg-emerald-700 text-white"
                    : "bg-sky-900 text-white"
                }`}
              >
                <span>{isEcological ? "🌱" : "💧"}</span>
                <span>{businessLineLabel}</span>
              </span>
              {product.category && (
                <span className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-semibold text-ink">
                  {product.category}
                </span>
              )}
              <span className="rounded-full bg-sage/15 px-2.5 py-0.5 text-[11px] font-semibold text-sage-deep">
                {ratingSummary.badge}
              </span>
            </div>

            <h1 className="display-m mt-3 text-ink">{product.title}</h1>

            {/* Barra de Calificación Calculada Dinámicamente por Producto */}
            <a
              href="#reviews"
              className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-bone-2/70 px-3.5 py-2 text-xs transition-colors hover:border-ink/30"
            >
              {ratingSummary.count > 0 ? (
                <>
                  <span className="flex items-center gap-0.5 text-[#EAB308]">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <StarIcon
                        key={n}
                        size={14}
                        filled={n <= Math.round(ratingSummary.rating)}
                      />
                    ))}
                  </span>
                  <strong className="font-semibold text-ink">
                    {ratingSummary.rating.toFixed(1)}
                  </strong>
                  <span className="text-mute underline">
                    ({ratingSummary.count}{" "}
                    {ratingSummary.count === 1 ? "reseña" : "reseñas"})
                  </span>
                </>
              ) : (
                <span className="text-mute underline">
                  Ver o escribir reseñas de este producto
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-medium text-[#047857]">
                <VerifiedBadgeIcon size={13} />
                <span>Envío Gratis en pagos online</span>
              </span>
            </a>

            <div className="mt-6 border-t border-line pt-6">
              <ProductPurchaseForm product={product} />
            </div>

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
          </div>
        </div>
      </div>

      {/* Reseñas aisladas estrictamente a este producto */}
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

            <div className="mt-8 grid gap-8 sm:mt-10 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <ProductCard key={item.id} product={item} />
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
    <div className="bg-bone pb-20 pt-[calc(var(--header-h)+2.5rem)] text-ink sm:pb-24 sm:pt-[calc(var(--header-h)+3rem)] md:pb-32">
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
