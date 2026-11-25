import "server-only";
import { flattenConnection } from "@shopify/hydrogen-react";
import { commerceDb, sortProductsWaterFilterFirst } from "@/lib/commerce/db";
import {
  mapEnterpriseProductToStorefrontProduct,
  STOREFRONT_COLLECTIONS,
} from "@/lib/commerce/engine";
import { generateStorefrontReviews357 } from "@/lib/reviews/simulation-357";
import { isShopifyConfigured, storefrontFetch } from "./client";
import {
  COLLECTION_PRODUCTS_QUERY,
  COLLECTIONS_QUERY,
  PRODUCT_QUERY,
  PRODUCTS_QUERY,
} from "./queries";
import type { Collection, Metafield, Product, ProductVariant, ShopImage } from "./types";

/** Cache tags revalidated by the webhook route (/api/revalidate). */
export const TAGS = { products: "products", collections: "collections" } as const;

/* ---------------- Raw Storefront shapes ---------------- */
type Nodes<T> = { nodes: T[] };
type RawProduct = Omit<Product, "images" | "variants" | "options" | "ingredients" | "feedingGuide" | "additionalInfo"> & {
  images: Nodes<ShopImage>;
  variants: Nodes<ProductVariant>;
  options: Array<{ name: string; optionValues: Array<{ name: string }> }>;
  ingredients: Metafield;
  feedingGuide: Metafield;
  additionalInfo: Metafield;
};
type RawCollection = Collection & { products?: Nodes<RawProduct> };

function normalizeProduct(raw: RawProduct): Product {
  return {
    ...raw,
    images: flattenConnection(raw.images),
    variants: flattenConnection(raw.variants),
    options: raw.options.map((o) => ({ name: o.name, values: o.optionValues.map((v) => v.name) })),
    ingredients: raw.ingredients?.value ?? null,
    feedingGuide: raw.feedingGuide?.value ?? null,
    additionalInfo: raw.additionalInfo?.value ?? null,
  };
}

/* ---------------- Catalog reads (backed by Quavite Enterprise Commerce DB) ---------------- */

const isDiscontinuedTitaniumProduct = (p: {
  id?: string;
  reference?: string;
  handle?: string;
  title?: string;
}) =>
  p.id === "prod-fil-002" ||
  p.reference === "FIL-002" ||
  (p.handle ?? "").toLowerCase().includes("titanium") ||
  (p.handle ?? "").toLowerCase().includes("titanio") ||
  (p.title ?? "").toLowerCase().includes("titanio");

export async function getProducts(opts: { first?: number; query?: string } = {}): Promise<Product[]> {
  const first = opts.first ?? 48;
  if (!isShopifyConfigured) {
    await commerceDb.ensureHydrated(true);
    return commerceDb.read((db) => {
      const storefrontDb = {
        ...db,
        reviews: generateStorefrontReviews357(db.reviews),
      };
      const activeProducts = sortProductsWaterFilterFirst(
        storefrontDb.products.filter((p) => p.status === "ACTIVE" && !isDiscontinuedTitaniumProduct(p)),
      ).map((p) => mapEnterpriseProductToStorefrontProduct(storefrontDb, p));
      const q = opts.query?.toLowerCase().trim();
      const filtered = q
        ? activeProducts.filter((p) =>
            `${p.title} ${p.productType} ${p.description} ${p.tags.join(" ")}`
              .toLowerCase()
              .includes(q),
          )
        : activeProducts;
      return filtered.slice(0, first);
    });
  }

  const data = await storefrontFetch<{ products: Nodes<RawProduct> }>(PRODUCTS_QUERY, {
    first,
    query: opts.query ?? null,
    sortKey: opts.query ? "RELEVANCE" : "BEST_SELLING",
  });
  return data.products.nodes.map(normalizeProduct);
}

const PRODUCT_HANDLE_ALIASES: Record<string, string> = {
  "videcol-chrome-pro": "quavite-chrome-pro",
  "purificador-grifo-videcol": "quavite-chrome-pro",
  "quavite-titanium-matte": "quavite-chrome-pro",
  "videcol-titanium-matte": "quavite-chrome-pro",
  "purificador-grifo-videcol-titanio-mate": "quavite-chrome-pro",
};

export async function getProduct(handle: string): Promise<Product | null> {
  const canonicalHandle = PRODUCT_HANDLE_ALIASES[handle] ?? handle;
  if (!isShopifyConfigured) {
    await commerceDb.ensureHydrated(true);
    return commerceDb.read((db) => {
      const storefrontDb = {
        ...db,
        reviews: generateStorefrontReviews357(db.reviews),
      };
      const ep = storefrontDb.products.find(
        (p) => (p.handle === canonicalHandle || p.handle === handle) && p.status === "ACTIVE",
      );
      return ep ? mapEnterpriseProductToStorefrontProduct(storefrontDb, ep) : null;
    });
  }

  const data = await storefrontFetch<{ product: RawProduct | null }>(PRODUCT_QUERY, {
    handle: canonicalHandle,
  });
  return data.product ? normalizeProduct(data.product) : null;
}

export async function getCollections(): Promise<Collection[]> {
  if (!isShopifyConfigured) return STOREFRONT_COLLECTIONS;

  const data = await storefrontFetch<{ collections: Nodes<Collection> }>(COLLECTIONS_QUERY, { first: 20 });
  return data.collections.nodes.filter((c) => c.handle !== "frontpage");
}

export async function getCollectionWithProducts(
  handle: string,
): Promise<{ collection: Collection; products: Product[] } | null> {
  if (!isShopifyConfigured) {
    const collection = STOREFRONT_COLLECTIONS.find((c) => c.handle === handle);
    if (!collection) return null;
    await commerceDb.ensureHydrated(true);
    const products = commerceDb.read((db) => {
      const storefrontDb = {
        ...db,
        reviews: generateStorefrontReviews357(db.reviews),
      };
      return sortProductsWaterFilterFirst(
        storefrontDb.products.filter(
          (p) =>
            p.status === "ACTIVE" &&
            !isDiscontinuedTitaniumProduct(p) &&
            (p.collections.includes(handle) || p.category === collection.title),
        ),
      ).map((p) => mapEnterpriseProductToStorefrontProduct(storefrontDb, p));
    });
    return { collection, products };
  }

  const data = await storefrontFetch<{ collection: RawCollection | null }>(COLLECTION_PRODUCTS_QUERY, {
    handle,
    first: 48,
  });
  if (!data.collection) return null;
  const { products, ...collection } = data.collection;
  return { collection, products: (products?.nodes ?? []).map(normalizeProduct) };
}

export { isShopifyConfigured };
