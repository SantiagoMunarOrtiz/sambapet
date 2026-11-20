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

export default async function ProductsPage() {
  const [products, collections] = await Promise.all([
    getProducts({ first: 24 }),
    getCollections(),
  ]);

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
            <p data-reveal className="eyebrow text-sage-deep">
              Catálogo Quavite
            </p>
            <h1 data-reveal className="display-l mt-2 text-ink sm:mt-3">
              Purificadores y Cartuchos
            </h1>
            <p data-reveal className="lede mt-2.5 text-mute sm:mt-3">
              Agua pura de grifo en cromo quirúrgico y titanio mate con cartuchos Aragon de 3.000 L.
            </p>
          </div>

          <div data-reveal className="no-scrollbar flex w-full items-center gap-2 overflow-x-auto py-1 lg:w-auto">
            <Link
              href="/products"
              aria-current="page"
              className="shrink-0 rounded-full border border-ink bg-ink px-4 py-2 text-xs font-medium text-bone"
            >
              Todos ({products.length})
            </Link>
            {collections.map((c) => (
              <Link
                key={c.id}
                href={`/collections/${c.handle}`}
                className="shrink-0 rounded-full border border-line bg-bone-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
              >
                {c.title}
              </Link>
            ))}
          </div>
        </Reveal>

        <div className="mt-7 h-auto w-full rounded-2xl border border-emerald-600/30 bg-emerald-600/8 p-5 md:mt-8 md:rounded-3xl md:p-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/15 px-3 py-0.5 text-xs font-bold text-emerald-900">
                📦 PAGO CONTRA ENTREGA EN TODA COLOMBIA
              </span>
              <h2 className="display-s mt-2 text-ink">
                Pide Hoy Sin Anticipos — Pagas al Recibir en Casa.
              </h2>
              <p className="mt-1 text-xs text-mute sm:text-sm">
                Selecciona <strong>Pago Contra Entrega</strong> en el checkout y paga al mensajero de Coordinadora, Envia o Servientrega cuando recibas tu pedido.
              </p>
            </div>
            <Link href="/checkout" className="btn btn-primary w-full shrink-0 md:w-auto">
              Ir al Checkout Contra Entrega
            </Link>
          </div>
        </div>

        {products.length === 0 ? (
          <div className="py-20 text-center">
            <p className="display-s text-ink">No hay productos disponibles en este momento.</p>
            <p className="mt-2 text-sm text-mute">Vuelve pronto o comunícate con nuestro equipo.</p>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-6 md:mt-12 md:grid-cols-2 md:gap-8 lg:grid-cols-3">
            {products.map((product, index) => (
              <ProductCard key={product.id} product={product} priority={index < 3} />
            ))}
          </div>
        )}
      </div>

      <ReviewsSection />
    </div>
  );
}
