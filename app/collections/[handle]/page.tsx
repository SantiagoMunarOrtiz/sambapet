import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/products/ProductCard";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { getCollections, getCollectionWithProducts } from "@/lib/shopify";
import { absoluteUrl, site } from "@/lib/utils/site";

type Props = {
  params: Promise<{ handle: string }>;
};

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const data = await getCollectionWithProducts(handle);
  if (!data) return { title: "Categoría No Encontrada" };

  const { collection } = data;
  const description =
    collection.description ||
    `Explora la categoría ${collection.title} para perros fabricada y empacada por ${site.name}.`;

  return {
    title: `${collection.title} para Perros`,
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
      { "@type": "ListItem", position: 2, name: "Productos para perros", item: absoluteUrl("/products") },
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
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c"),
        }}
      />
      <div className="container-x">
        <nav aria-label="Ruta de navegación" className="text-xs text-[#273447]">
          <ol className="flex items-center gap-2">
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
            <li aria-hidden>/</li>
            <li aria-current="page" className="font-semibold text-[#192B46]">
              {collection.title}
            </li>
          </ol>
        </nav>

        <div className="mt-5 flex flex-col justify-between gap-6 border-b border-line pb-8 sm:mt-6 sm:pb-10 lg:flex-row lg:items-end">
          <div>
            <p className="eyebrow text-[#B94417]">Categoría Canina · Samba Pet</p>
            <h1 className="display-l mt-2.5 text-[#192B46] sm:mt-3">{collection.title}</h1>
            {collection.description && (
              <p className="lede mt-3 text-[#273447] sm:mt-4">{collection.description}</p>
            )}
          </div>

          <div className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1">
            <Link
              href="/products"
              className="shrink-0 rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-[#192B46] transition-colors hover:border-[#B94417]"
            >
              Ver todos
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
                      ? "shrink-0 rounded-full border border-[#192B46] bg-[#192B46] px-4 py-2 text-xs font-semibold text-white"
                      : "shrink-0 rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-[#192B46] transition-colors hover:border-[#B94417]"
                  }
                >
                  {c.title}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="mt-10 grid items-stretch gap-8 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product, index) => (
            <div key={product.id} className="flex h-full w-full">
              <ProductCard product={product} priority={index < 3} />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-16">
        <ReviewsSection
          key={collection.handle}
          defaultProductHandle={products.length === 1 ? products[0].handle : "all"}
          strictProductIsolation={products.length === 1}
          productTitleContext={collection.title}
        />
      </div>
    </>
  );
}

export default async function CollectionPage(props: Props) {
  return (
    <div className="bg-[#FFF8F0] pb-20 pt-[calc(var(--header-h)+2.5rem)] text-[#192B46] sm:pb-24 sm:pt-[calc(var(--header-h)+3.5rem)] md:pb-32">
      <CollectionContent {...props} />
    </div>
  );
}
