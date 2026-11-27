import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductCard } from "@/components/products/ProductCard";
import { SearchIcon } from "@/components/ui/Icons";
import { getProducts } from "@/lib/shopify";

export const metadata: Metadata = {
  title: "Buscar Productos para Perros",
  description:
    "Busca galletas de hígado horneadas, alimento seco balanceado, pouches dispensadores de paseo, tallas o SKUs en Samba Pet Colombia.",
  alternates: { canonical: "/search" },
};

type Props = {
  searchParams: Promise<{ q?: string; categoria?: string }>;
};

async function SearchResults({ searchParams }: Props) {
  const { q, categoria } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const activeCategory = typeof categoria === "string" ? categoria.trim() : "ALL";

  const allMatching = await getProducts({ first: 40, query: query || undefined });
  const products =
    activeCategory === "ALL" || !activeCategory
      ? allMatching
      : allMatching.filter((p) => (p.category ?? p.productType) === activeCategory);

  return (
    <>
      <div className="border-b border-line pb-8 sm:pb-10">
        <p className="eyebrow text-[#B94417]">Buscador del Catálogo Canino · Samba Pet</p>
        <h1 className="display-l mt-2.5 text-[#192B46] sm:mt-3">Buscar Productos para Perros</h1>

        <form
          action="/search"
          method="GET"
          className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:max-w-xl sm:flex-row sm:items-center sm:gap-3"
        >
          <div className="relative flex-1">
            <label htmlFor="search-input" className="sr-only">
              Buscar productos para perros
            </label>
            <input
              id="search-input"
              name="q"
              type="search"
              defaultValue={query}
              placeholder="Busca galletas de hígado, alimento seco, pouch de paseo, talla o SKU…"
              className="h-12 w-full rounded-full border border-line bg-white pl-5 pr-11 text-base text-[#192B46] placeholder:text-[#273447]/65 focus:border-[#B94417] focus:outline-none sm:text-sm"
            />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[#273447]">
              <SearchIcon size={18} />
            </span>
          </div>
          <button
            type="submit"
            className="btn btn-primary w-full sm:w-auto"
          >
            Buscar
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Link
            href={query ? `/search?q=${encodeURIComponent(query)}` : "/search"}
            className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeCategory === "ALL" || !activeCategory
                ? "border-[#192B46] bg-[#192B46] text-white"
                : "border-[#192B46]/20 bg-white text-[#192B46] hover:border-[#B94417]"
            }`}
          >
            Todo el Catálogo
          </Link>
          {["Alimento Seco", "Snacks y Galletas"].map((cat) => (
            <Link
              key={cat}
              href={
                query
                  ? `/search?q=${encodeURIComponent(query)}&categoria=${encodeURIComponent(cat)}`
                  : `/search?categoria=${encodeURIComponent(cat)}`
              }
              className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeCategory === cat
                  ? "border-[#192B46] bg-[#192B46] text-white"
                  : "border-[#192B46]/20 bg-white text-[#192B46] hover:border-[#B94417]"
              }`}
            >
              🐾 {cat}
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-8 sm:mt-10">
        {query && (
          <p className="mb-6 text-sm text-[#273447]">
            Mostrando {products.length}{" "}
            {products.length === 1 ? "resultado" : "resultados"} para{" "}
            <strong className="font-semibold text-[#192B46]">&ldquo;{query}&rdquo;</strong>
          </p>
        )}

        {products.length === 0 ? (
          <div className="rounded-2xl border border-line bg-white p-10 text-center sm:p-12">
            <p className="display-s text-[#192B46]">
              No encontramos productos que coincidan.
            </p>
            <p className="mt-2 text-sm text-[#273447]">
              Prueba con otra palabra clave o explora todo el catálogo de productos para perros de Samba Pet.
            </p>
            <Link
              href="/products"
              className="btn btn-primary mt-6"
            >
              Ver productos para perros
            </Link>
          </div>
        ) : (
          <div className="grid items-stretch gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <div key={product.id} className="flex h-full w-full">
                <ProductCard key={product.id} product={product} />
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export default function SearchPage(props: Props) {
  return (
    <div className="bg-[#FFF8F0] pb-20 pt-[calc(var(--header-h)+2.5rem)] text-[#192B46] sm:pb-24 sm:pt-[calc(var(--header-h)+3.5rem)] md:pb-32">
      <div className="container-x">
        <Suspense
          fallback={
            <div className="py-16 text-sm text-[#273447]">Cargando buscador Samba Pet…</div>
          }
        >
          <SearchResults {...props} />
        </Suspense>
      </div>
    </div>
  );
}
