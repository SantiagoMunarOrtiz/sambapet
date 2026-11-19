import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductCard } from "@/components/products/ProductCard";
import { getCollections, getCollectionWithProducts } from "@/lib/shopify";
import { absoluteUrl, site } from "@/lib/utils/site";

type Props = {
  params: Promise<{ handle: string }>;
};

export async function generateStaticParams() {
  const collections = await getCollections();
  return collections.map((c) => ({ handle: c.handle }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const data = await getCollectionWithProducts(handle);
  if (!data) return { title: "Colección No Encontrada" };

  const { collection } = data;
  const description =
    collection.description ||
    `Explora la línea de ${collection.title} fabricada y empacada por ${site.name}.`;

  return {
    title: `Colección ${collection.title}`,
    description,
    alternates: { canonical: `/collections/${collection.handle}` },
  };
}

async function CollectionContent({ params }: Props) {
  const { handle } = await params;
  const [data, collections] = await Promise.all([
    getCollectionWithProducts(handle),
    getCollections(),
  ]);

  if (!data) notFound();
  const { collection, products } = data;

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Productos", item: absoluteUrl("/products") },
      {
        "@type": "ListItem",
        position: 3,
        name: collection.title,
        item: absoluteUrl(`/collections/${collection.handle}`),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />
      <div className="container-x">
        <nav aria-label="Ruta de navegación" className="text-xs text-mute">
          <ol className="flex items-center gap-2">
            <li>
              <Link href="/" className="hover:text-ink">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>
              <Link href="/products" className="hover:text-ink">
                Productos
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-ink">
              {collection.title}
            </li>
          </ol>
        </nav>

        <div className="mt-5 flex flex-col justify-between gap-6 border-b border-line pb-8 sm:mt-6 sm:pb-10 lg:flex-row lg:items-end">
          <div>
            <p className="eyebrow text-sage-deep">Colección</p>
            <h1 className="display-l mt-2.5 text-ink sm:mt-3">{collection.title}</h1>
            {collection.description && (
              <p className="lede mt-3 text-mute sm:mt-4">{collection.description}</p>
            )}
          </div>

          <div className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1">
            <Link
              href="/products"
              className="shrink-0 rounded-full border border-line bg-bone-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
            >
              Todos
            </Link>
            {collections.map((c) => {
              const active = c.handle === collection.handle;
              return (
                <Link
                  key={c.id}
                  href={`/collections/${c.handle}`}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "shrink-0 rounded-full border border-ink bg-ink px-4 py-2 text-xs font-medium text-bone"
                      : "shrink-0 rounded-full border border-line bg-bone-2 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
                  }
                >
                  {c.title}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="mt-10 grid gap-8 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product, index) => (
            <ProductCard key={product.id} product={product} priority={index < 3} />
          ))}
        </div>
      </div>
    </>
  );
}

export default function CollectionPage(props: Props) {
  return (
    <div className="bg-bone pb-20 pt-[calc(var(--header-h)+2.5rem)] text-ink sm:pb-24 sm:pt-[calc(var(--header-h)+3.5rem)] md:pb-32">
      <Suspense fallback={<div className="container-x py-16 text-sm text-mute">Cargando colección…</div>}>
        <CollectionContent {...props} />
      </Suspense>
    </div>
  );
}
