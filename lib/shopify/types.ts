/**
 * Normalised commerce types used by the UI. Shopify responses are mapped into
 * these shapes so components never depend on raw GraphQL connections.
 */
import type { MoneyLike } from "@/lib/utils";

export type Money = MoneyLike;

export type ShopImage = {
  url: string;
  altText: string | null;
  width: number;
  height: number;
};

export type SelectedOption = { name: string; value: string };

export type ProductVariant = {
  id: string;
  sku?: string;
  title: string;
  availableForSale: boolean;
  availableQuantity?: number;
  stockUnitLabel?: string;
  unitsPerPack?: number;
  price: Money;
  compareAtPrice: Money | null;
  selectedOptions: SelectedOption[];
  image: ShopImage | null;
};

export type ProductOption = { name: string; values: string[] };

export type Metafield = { key: string; namespace: string; value: string; type: string } | null;

export type Product = {
  id: string;
  reference?: string;
  handle: string;
  title: string;
  businessLine?: "WATER_FILTERS" | "ECOLOGICAL_PRODUCTS";
  category?: string;
  productType: string;
  description: string;
  descriptionHtml: string;
  vendor: string;
  tags: string[];
  availableForSale: boolean;
  totalAvailableStock?: number;
  cardConfig?: {
    backgroundColor: string;
    imageScale: number;
    imagePositionX: number;
    imagePositionY: number;
    objectFit?: "contain" | "cover";
  };
  sustainability?: {
    isCompostable: boolean;
    compostabilityType?:
      | "HOME_COMPOSTABLE"
      | "INDUSTRIAL_COMPOSTABLE"
      | "BIODEGRADABLE"
      | "REUSABLE_ECOLOGICAL"
      | null;
    certificationStandard?: string | null;
    materialBase?: string | null;
  };
  reviewSummary?: {
    rating: number;
    count: number;
    verifiedCount: number;
  };
  mercadoLibreUrl?: string | null;
  mercadoLibreEnabled?: boolean;
  authenticityInfo?: {
    manufacturerName: string;
    distributorName: string;
    referenceCode: string;
    hasVerifiedSupplier: boolean;
    certificationStandard: string | null;
    technicalDocSummary: string;
    compatibilityList: string[];
  };
  featuredImage: ShopImage | null;
  images: ShopImage[];
  options: ProductOption[];
  variants: ProductVariant[];
  priceRange: { minVariantPrice: Money; maxVariantPrice: Money };
  seo: { title: string | null; description: null | string };
  /** Structured content from metafields (namespace `custom`). Null when not set in Shopify. */
  ingredients: string | null;
  feedingGuide: string | null;
  additionalInfo: string | null;
  updatedAt: string;
};

export type Collection = {
  id: string;
  handle: string;
  title: string;
  description: string;
  image: ShopImage | null;
  updatedAt: string;
};

export type CartLine = {
  id: string;
  quantity: number;
  cost: { totalAmount: Money };
  merchandise: {
    id: string;
    sku?: string;
    unitsPerPack?: number;
    title: string;
    selectedOptions: SelectedOption[];
    image: ShopImage | null;
    price: Money;
    product: { handle: string; title: string };
  };
};

export type Cart = {
  id: string | null;
  checkoutUrl: string | null;
  totalQuantity: number;
  lines: CartLine[];
  cost: { subtotalAmount: Money; totalAmount: Money };
};

export const EMPTY_CART: Cart = {
  id: null,
  checkoutUrl: null,
  totalQuantity: 0,
  lines: [],
  cost: {
    subtotalAmount: { amount: "0", currencyCode: "COP" },
    totalAmount: { amount: "0", currencyCode: "COP" },
  },
};
