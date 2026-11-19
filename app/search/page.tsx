import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductCard } from "@/components/products/ProductCard";
import { SearchIcon } from "@/components/ui/Icons";
import { getProducts } from "@/lib/shopify";

export const metadata: Metadata = {
  title: "Buscar Productos",
  description: "Busca purificadores de agua de grifo, sistemas Quavite y cartuchos Aragon.",
  alternates: { canonical: "/search" },
};

type Props = {
  searchParams: Promise<{ q?: string }>;
};

async function SearchResults({ searchParams }: Props) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const products = await getProducts({ first: 24, query: query || undefined });

  return (
    <>
      <div className="border-b border-line pb-8 sm:pb-10">
        <p className="eyebrow text-sage-deep">Búsqueda en el Catálogo</p>
        <h1 className="display-l mt-2.5 text-ink sm:mt-3">Buscar Productos</h1>

        <form action="/search" method="GET" className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:max-w-xl sm:flex-row sm:items-center sm:gap-3">
          <div className="relative flex-1">
            <label htmlFor="search-input" className="sr-only">
              Buscar productos
            </label>
            <input
              id="search-input"
              name="q"
              type="search"
              defaultValue={query}
              placeholder="Busca filtros de grifo, Quavite Chrome, cartuchos Aragon…"
              className="h-12 w-full rounded-full border border-line bg-bone-2 pl-5 pr-11 text-base text-ink placeholder:text-mute focus:border-ink focus:outline-none sm:text-sm"
            />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-mute">
              <SearchIcon size={18} />
            </span>
          </div>
          <button type="submit" className="btn btn-primary w-full sm:w-auto">
            Buscar
          </button>
        </form>
      </div>

      <div className="mt-8 sm:mt-10">
        {query && (
          <p className="mb-6 text-sm text-mute">
            Mostrando {products.length} {products.length === 1 ? "resultado" : "resultados"} para{" "}
            <strong className="font-medium text-ink">&ldquo;{query}&rdquo;</strong>
          </p>
        )}

        {products.length === 0 ? (
          <div className="rounded-2xl border border-line bg-bone-2/60 p-10 text-center sm:p-12">
            <p className="display-s text-ink">No encontramos productos que coincidan.</p>
            <p className="mt-2 text-sm text-mute">
              Prueba con otra palabra clave o explora todo nuestro catálogo.
            </p>
            <Link href="/products" className="btn btn-primary mt-6">
              Ver Todos los Productos
            </Link>
          </div>
        ) : (
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export default function SearchPage(props: Props) {
  return (
    <div className="bg-bone pb-20 pt-[calc(var(--header-h)+2.5rem)] text-ink sm:pb-24 sm:pt-[calc(var(--header-h)+3.5rem)] md:pb-32">
      <div className="container-x">
        <Suspense
          fallback={
            <div className="py-16 text-sm text-mute">Cargando buscador…</div>
          }
        >
          <SearchResults {...props} />
        </Suspense>
      </div>
    </div>
  );
}
