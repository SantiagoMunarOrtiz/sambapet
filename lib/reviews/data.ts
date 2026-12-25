import type { BusinessLine } from "@/lib/commerce/types";

export type ReviewProductHandle = string;

export type VerifiedReview = {
  id: string;
  author: string;
  initials: string;
  city: string;
  householdType?: string;
  waterUsage?: string;
  installTime?: string;
  productHandle: ReviewProductHandle;
  productTitle: string;
  variantTitle: string;
  businessLine?: BusinessLine;
  category?: string;
  rating: number;
  title: string;
  comment: string;
  dateLabel: string;
  verifiedPurchase: boolean;
  orderCode?: string | null;
  highlightTag?: string;
  benefits?: string[];
  photoUrl?: string;
  photoCaption?: string;
  helpfulCount: number;
  roleBadge?: string;
};

export type ProductRatingSummary = {
  rating: number;
  count: number;
  verifiedCount: number;
  recommendPercent: number;
  badge: string;
  salesNote: string;
};

export const PRODUCT_REVIEW_OPTIONS: Array<{
  handle: ReviewProductHandle;
  title: string;
  businessLine: BusinessLine;
  category: string;
  variants: string[];
}> = [
  {
    handle: "galletas-de-higado-samba-pet",
    title: "Galletas de Hígado Horneadas para Perros · Samba Pet",
    businessLine: "WATER_FILTERS",
    category: "Snacks y Galletas",
    variants: [
      "Bolsa Doypack Resellable x 200 g (1 Unidad)",
      "Pack Ahorro x 3 Bolsas (600 g · 3 Unidades)",
      "Caja Mayorista x 12 Bolsas (2,4 kg · Contiene 12 Unidades)",
    ],
  },
  {
    handle: "alimento-seco-horneado-perros-samba-pet",
    title: "Alimento Seco Balanceado Horneado para Perros · Samba Pet",
    businessLine: "WATER_FILTERS",
    category: "Alimento Seco",
    variants: [
      "Bolsa Doypack x 1 kg · Mordida Mediana/Grande (Croqueta 14 mm · 1 Unidad)",
      "Bolsa Doypack x 1 kg · Razas Pequeñas (Croqueta 9 mm · 1 Unidad)",
      "Caja Mayorista x 10 Bolsas (10 kg · Contiene 10 Unidades de 1 kg)",
    ],
  },
  {
    handle: "pouch-dispensador-hermetico-paseo-samba-pet",
    title: "Alimento Seco Horneado Cachorros y Razas Pequeñas · Samba Pet",
    businessLine: "WATER_FILTERS",
    category: "Alimento Seco",
    variants: [
      "Bolsa Doypack x 500 g · Croqueta Pequeña 9 mm (1 Unidad)",
      "Bolsa Doypack x 1,5 kg · Ahorro Mensual (Contiene 3 Unidades equivalentes de 500 g)",
      "Caja Mayorista x 10 Bolsas de 500 g (5 kg · Contiene 10 Unidades)",
    ],
  },
  {
    handle: "kit-entrenamiento-y-nutricion-perros-samba-pet",
    title: "Combo Nutrición Diaria y Premios (Alimento Seco 1 kg + 2 Galletas Hígado 200 g)",
    businessLine: "WATER_FILTERS",
    category: "Snacks y Galletas",
    variants: [
      "Combo Perro Feliz · 1,4 kg Totales (1x Alimento 1 kg + 2x Galletas Hígado 200 g)",
    ],
  },
];

export const BENEFIT_PRESET_TAGS = [
  "A mi perro le encantó el sabor natural",
  "Excelente cierre hermético y frescura",
  "Tamaño ideal para entrenamiento y paseo",
  "Ingredientes reales de grado alimenticio",
  "Empaque resistente y entrega puntual",
  "Excelente rentabilidad por caja mayorista",
];

/**
 * En Samba Pet cada SKU nuevo comienza con CERO reseñas hasta recibir opiniones reales
 * verificadas de sus propios compradores.
 */
export const INITIAL_VERIFIED_REVIEWS: VerifiedReview[] = [];

export const PRODUCT_METADATA_BADGES: Record<
  string,
  { badge: string; salesNote: string; defaultCount: number; defaultRating: number }
> = {
  "galletas-de-higado-samba-pet": {
    badge: "Hígado Bovino Real · Horneado en Planta",
    salesNote: "Presentación por unidad (200 g), pack x 3 o caja x 12 unidades",
    defaultCount: 0,
    defaultRating: 0,
  },
  "alimento-seco-horneado-perros-samba-pet": {
    badge: "Nutrición Completa · Croqueta Horneada",
    salesNote: "Presentación por unidad (1 kg) o caja mayorista x 10 unidades",
    defaultCount: 0,
    defaultRating: 0,
  },
  "pouch-dispensador-hermetico-paseo-samba-pet": {
    badge: "Micro-Croqueta Horneada 9 mm · Cachorros y Razas Pequeñas",
    salesNote: "Presentación por bolsa (500 g), pack ahorro (1,5 kg) o caja mayorista x 10 bolsas",
    defaultCount: 0,
    defaultRating: 0,
  },
  "kit-entrenamiento-y-nutricion-perros-samba-pet": {
    badge: "Combo Nutrición Diaria y Premios · 1,4 kg",
    salesNote: "Incluye 1 bolsa alimento seco 1 kg + 2 bolsas galletas de hígado 200 g",
    defaultCount: 0,
    defaultRating: 0,
  },
};

export function getReviewsForProduct(handle: ReviewProductHandle | "all"): VerifiedReview[] {
  if (handle === "all") return INITIAL_VERIFIED_REVIEWS;
  return INITIAL_VERIFIED_REVIEWS.filter((r) => r.productHandle === handle);
}

/**
 * Returns the product rating summary.
 * Every new SKU starts with 0 reviews (`count: 0, rating: 0`) until authentic buyer reviews exist.
 */
export function getProductRatingSummary(
  handle: string,
  liveSummary?: { rating?: number; count?: number; verifiedCount?: number } | null,
): ProductRatingSummary {
  const meta = PRODUCT_METADATA_BADGES[handle] ?? {
    badge: "Calidad Industrial Samba Pet",
    salesNote: "Fabricado y empacado por Samba Pet en Colombia",
    defaultCount: 0,
    defaultRating: 0,
  };

  const liveCount = liveSummary?.count ?? 0;
  const liveRating = liveSummary?.rating ?? 0;
  const verifiedCount = liveSummary?.verifiedCount ?? liveCount;

  if (liveCount > 0 && liveRating > 0) {
    return {
      rating: Number(liveRating.toFixed(1)),
      count: liveCount,
      verifiedCount,
      recommendPercent: liveRating >= 4.5 ? 98 : 92,
      badge: meta.badge,
      salesNote: meta.salesNote,
    };
  }

  return {
    rating: 0,
    count: 0,
    verifiedCount: 0,
    recommendPercent: 0,
    badge: meta.badge,
    salesNote: meta.salesNote,
  };
}
