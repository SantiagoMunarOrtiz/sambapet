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

          {/* Ficha Estructurada Geyser Euro 61005 + Cartucho Aragon 30050 (Revisión 24 de noviembre de 2026) */}
          {!isEcological && (
            <div className="mt-8 space-y-4 rounded-2xl border border-[#047857]/25 bg-white p-5 shadow-2xs">
              {product.handle === "cartucho-aragon-multietapa" ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[#ECFDF5] px-3 py-1 font-mono text-[11px] font-bold text-[#047857]">
                      Repuesto Original · Referencia Aragon 30050 (Para Geyser Euro 61005)
                    </span>
                    <Link
                      href="/#estudios-geyser-euro"
                      className="text-xs font-bold text-[#047857] underline hover:text-ink"
                    >
                      Ver tablas de laboratorio y estudios Geyser →
                    </Link>
                  </div>
                  <h3 className="text-base font-bold text-ink">
                    Cartucho Aragon para tu Geyser Euro (Ref. 30050)
                  </h3>
                  <p className="text-xs leading-relaxed text-ink/85 sm:text-sm">
                    Cuando llegue el momento del cambio, conserva el filtro y reemplaza únicamente el cartucho. <strong>Sirve para todo tipo de filtro de grifo de la línea Geyser Euro (Ref. 61005 y compatibles con núcleo roscado Aragon Ref. 30050)</strong>. Rinde hasta 3.000 litros según el agua de entrada, con regeneración aproximada cada 300–500 litros.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Link
                      href="/products/quavite-chrome-pro"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-3.5 py-2 text-xs font-bold text-[#047857] hover:bg-[#047857] hover:text-white"
                    >
                      <span>Ver filtro completo Geyser Euro 61005 ($303.999 COP con bono)</span>
                      <span aria-hidden>→</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                    <span className="rounded-full bg-[#ECFDF5] px-3 py-1 font-mono text-[11px] font-bold text-[#047857]">
                      Referencia Geyser Euro 61005 · Cartucho Aragon 30050
                    </span>
                    <Link
                      href="/#estudios-geyser-euro"
                      className="text-xs font-bold text-[#047857] underline hover:text-ink"
                    >
                      Ver pestañas de estudios y eliminación de bacterias →
                    </Link>
                  </div>

                  {/* 1. Eliminación de Bacterias + Plata Activa (Ag+) */}
                  <div className="rounded-xl border-2 border-[#047857]/30 bg-[#ECFDF5]/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink">
                        1. 🦠 Retención de Bacterias y Plata Activa (Ag+)
                      </h3>
                      <span className="rounded-md bg-[#047857] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        Polímero Aragon + Ag+
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink/85 sm:text-sm">
                      El núcleo microporoso <strong>Aragon (Ref. 30050)</strong> retiene bacterias y microorganismos por filtración mecánica laberíntica y adsorción electrocinética, mientras la <strong>plata metálica (Ag+)</strong> integrada en el polímero impide que las bacterias se reproduzcan dentro del cartucho.
                    </p>
                  </div>

                  {/* 2. Una sola llave para llenar la jarra y lavar los platos */}
                  <div className="rounded-xl border border-line bg-bone/50 p-4">
                    <h3 className="text-sm font-bold text-ink">
                      2. Una sola llave para llenar la jarra y lavar los platos
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-ink/85 sm:text-sm">
                      Gira la palanca para servir agua filtrada en tu vaso, llenar el termo o preparar el tinto. Cuando vayas a lavar los platos, vuelve al chorro normal. El kit incluye el filtro <strong>Geyser Euro (Ref. 61005)</strong> y un <strong>cartucho Aragon (Ref. 30050)</strong>.
                    </p>
                  </div>

                  {/* 3. ¿Te molesta el sabor a cloro? */}
                  <div className="rounded-xl border border-line bg-bone/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink">
                        3. ¿Te molesta el sabor a cloro? (Manual Pág. 35)
                      </h3>
                      <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-[#047857]">
                        150 L: 99 % · 1.000 L: 95 % · 3.000 L: 95 %
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink/85 sm:text-sm">
                      Geyser reporta que su filtro Euro redujo el cloro un <strong>99 % a los 150 litros</strong> y un <strong>95 % tanto a los 1.000 como a los 3.000 litros</strong>. El resultado depende del agua de entrada. El fabricante recomienda filtrar a un caudal de <strong>hasta 0,5 litros por minuto</strong>.
                    </p>
                    <Link
                      href="/#estudios-geyser-euro"
                      className="mt-2 inline-block text-xs font-bold text-[#047857] underline hover:text-ink"
                    >
                      Ver tabla completa del manual en español (pág. 35) →
                    </Link>
                  </div>

                  {/* 4. ¿Le sirve a mi grifo? Sirve para todo tipo de filtro y grifo */}
                  <div
                    id="compatibilidad-grifo"
                    className="rounded-xl border-2 border-[#047857]/35 bg-[#ECFDF5]/65 p-4"
                  >
                    <h3 className="text-sm font-bold text-ink">
                      4. ✓ Sirve para todo tipo de filtro y grifo de cocina (Adaptadores Universales Incluidos)
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-ink/85 sm:text-sm">
                      Su sistema de acople universal <strong>sirve para todo tipo de filtro y grifo de cocina</strong>. El manual (pág. 36) incluye <strong>montaje directo en grifos con rosca externa M22 × 1</strong> y <strong>kit de adaptadores universales para rosca interna M24 × 1 y griferías estándar</strong>. Si tienes dudas, envíanos una foto de la boquilla y te confirmamos al instante por WhatsApp.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2.5">
                      <a
                        href="https://wa.me/573155894782?text=Hola%20VIDECOL%2C%20te%20env%C3%ADo%20una%20foto%20de%20la%20boquilla%20de%20mi%20grifo%20para%20revisar%20si%20es%20compatible%20con%20el%20Geyser%20Euro%2061005."
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#047857] px-3.5 py-2 text-xs font-extrabold text-white shadow-2xs hover:bg-[#065F46]"
                      >
                        <span>📷 Enviar foto de mi grifo por WhatsApp (+57 315 589 4782)</span>
                        <span aria-hidden>↗</span>
                      </a>
                    </div>
                  </div>

                  {/* 5. ¿Cuándo toca limpiar o cambiar el cartucho? */}
                  <div className="rounded-xl border border-line bg-bone/50 p-4">
                    <h3 className="text-sm font-bold text-ink">
                      5. ¿Cuándo toca limpiar o cambiar el cartucho?
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-ink/85 sm:text-sm">
                      Geyser sitúa la regeneración aproximadamente entre <strong>300 y 500 litros</strong>, según el agua de entrada. El máximo total indicado es de <strong>3.000 litros por cartucho</strong>. Si baja el flujo de agua filtrada, revisa las instrucciones de mantenimiento. Cuando toque reemplazarlo, conservas el equipo y compras el cartucho Aragon (Ref. 30050) por separado.
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <Link
                        href="/products/cartucho-aragon-multietapa"
                        className="text-xs font-bold text-[#047857] underline hover:text-ink"
                      >
                        Ver repuesto Cartucho Aragon Ref. 30050 ($44.999 COP) →
                      </Link>
                    </div>
                  </div>

                  {/* 6. ¿Qué agua puedo usar? */}
                  <div className="rounded-xl border border-line bg-bone/50 p-4">
                    <h3 className="text-sm font-bold text-ink">
                      6. ¿Qué agua puedo usar?
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-ink/85 sm:text-sm">
                      Úsalo en la llave de <strong>agua fría de una red de agua potable</strong>. Si el acueducto emite una alerta de calidad, sigue las indicaciones de la autoridad local.
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                      <a
                        href="https://www.who.int/es/news-room/fact-sheets/detail/drinking-water"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#047857] underline hover:text-ink"
                      >
                        Guía OMS sobre calidad del agua potable doméstica ↗
                      </a>
                      <Link
                        href="/#comparador-botellones"
                        className="font-semibold text-[#047857] underline hover:text-ink"
                      >
                        Calcular cuánto ahorras frente a botellones →
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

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
