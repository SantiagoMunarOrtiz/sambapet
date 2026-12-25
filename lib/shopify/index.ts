import "server-only";
import { flattenConnection } from "@shopify/hydrogen-react";
import { commerceDb, sortProductsWaterFilterFirst } from "@/lib/commerce/db";
import {
  mapEnterpriseProductToStorefrontProduct,
  STOREFRONT_COLLECTIONS,
} from "@/lib/commerce/engine";
import { isShopifyConfigured, storefrontFetch } from "./client";
import {
  COLLECTION_PRODUCTS_QUERY,
  COLLECTIONS_QUERY,
  PRODUCT_QUERY,
  PRODUCTS_QUERY,
} from "./queries";
import type { Collection, Metafield, Product, ProductVariant, ShopImage } from "./types";
import { matchesCanineProductSearch } from "@/lib/utils";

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

/* ---------------- Catalog reads (backed by Samba Pet Enterprise Commerce DB) ---------------- */

export async function getProducts(opts: {
  first?: number;
  query?: string;
  compactForCards?: boolean;
} = {}): Promise<Product[]> {
  const first = opts.first ?? 48;
  if (!isShopifyConfigured) {
    await commerceDb.ensureHydrated();
    return commerceDb.read((db) => {
      const storefrontDb = {
        ...db,
        reviews: (db.reviews ?? []).filter((r) => !r.isTestData),
      };
      const activeProducts = sortProductsWaterFilterFirst(
        storefrontDb.products.filter((p) => p.status === "ACTIVE"),
      ).map((p) => mapEnterpriseProductToStorefrontProduct(storefrontDb, p));
      const q = opts.query?.trim();
      const filtered = q
        ? activeProducts.filter((p) => {
            const variantBlob = p.variants
              .map((v) => `${v.sku ?? ""} ${v.title}`)
              .join(" ");
            const haystack = `${p.title} ${p.reference ?? ""} ${p.category ?? ""} ${p.productType} ${p.description} ${p.ingredients ?? ""} ${p.tags.join(" ")} ${variantBlob}`;
            return matchesCanineProductSearch(q, haystack);
          })
        : activeProducts;
      const sliced = filtered.slice(0, first);
      if (opts.compactForCards) {
        return sliced.map((p) => ({
          ...p,
          descriptionHtml: "",
          ingredients: null,
          feedingGuide: null,
          additionalInfo: null,
        }));
      }
      return sliced;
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
  "galletas-de-higado": "galletas-de-higado-samba-pet",
  "alimento-seco-perros": "alimento-seco-horneado-perros-samba-pet",
  "alimento-cachorros-samba-pet": "pouch-dispensador-hermetico-paseo-samba-pet",
  "pouch-dispensador": "pouch-dispensador-hermetico-paseo-samba-pet",
};

export async function getProduct(handle: string): Promise<Product | null> {
  const canonicalHandle = PRODUCT_HANDLE_ALIASES[handle] ?? handle;
  if (!isShopifyConfigured) {
    await commerceDb.ensureHydrated();
    return commerceDb.read((db) => {
      const storefrontDb = {
        ...db,
        reviews: (db.reviews ?? []).filter((r) => !r.isTestData),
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

const COLLECTION_HANDLE_ALIASES: Record<string, string> = {
  "snacks-horneados": "snacks-y-galletas",
  "cajas-mayoristas": "kits-caninos",
};

export async function getCollectionWithProducts(
  handle: string,
): Promise<{ collection: Collection; products: Product[] } | null> {
  const canonicalHandle = COLLECTION_HANDLE_ALIASES[handle] ?? handle;
  if (!isShopifyConfigured) {
    const collection = STOREFRONT_COLLECTIONS.find(
      (c) => c.handle === canonicalHandle || c.handle === handle,
    );
    if (!collection) return null;
    await commerceDb.ensureHydrated();
    const products = commerceDb.read((db) => {
      const storefrontDb = {
        ...db,
        reviews: (db.reviews ?? []).filter((r) => !r.isTestData),
      };
      return sortProductsWaterFilterFirst(
        storefrontDb.products.filter(
          (p) =>
            p.status === "ACTIVE" &&
            (p.collections.includes(canonicalHandle) ||
              p.collections.includes(handle) ||
              p.category === collection.title),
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
