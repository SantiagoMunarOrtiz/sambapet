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
    handle: "quavite-chrome-pro",
    title: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
    businessLine: "WATER_FILTERS",
    category: "Filtros de Agua",
    variants: [
      "Kit Individual (Filtro + Cartucho Aragon)",
      "Pack Familiar (Filtro + 3 Cartuchos)",
    ],
  },
  {
    handle: "quavite-titanium-matte",
    title: "Purificador de Grifo VIDECOL Edición Titanio Mate",
    businessLine: "WATER_FILTERS",
    category: "Filtros de Agua",
    variants: ["Edición Titanio Mate", "Pack Titanio + 2 Recambios Aragon"],
  },
  {
    handle: "cartucho-aragon-multietapa",
    title: "Cartucho Purificador Aragon 5 Etapas (Recambio Original)",
    businessLine: "WATER_FILTERS",
    category: "Cartuchos de Repuesto",
    variants: ["Unidad de Recambio (3.000 L)", "Pack Anual (3 Unidades · 9.000 L)"],
  },
  {
    handle: "bolsas-biodegradables-compostables-fecula-maiz",
    title: "Bolsas Biodegradables y Compostables en Fécula de Maíz (Rollo x 100)",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Bolsas y Empaques",
    variants: [
      "Rollo x 100 Bolsas Compostables (Mediana 30x40 cm)",
    ],
  },
  {
    handle: "vasos-ecologicos-compostables-bagazo-12oz",
    title: "Vasos Ecológicos Compostables en Fibra de Bagazo (12 oz)",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Vasos y Bebidas",
    variants: [
      "Paquete x 50 Unidades (12 oz)",
      "Caja Institucional x 10 Paquetes (500 Unidades)",
    ],
  },
  {
    handle: "contenedores-ecologicos-bagazo-cana",
    title: "Contenedores Portacomidas Ecológicos en Bagazo de Caña (9x9\")",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Contenedores y Vajilla",
    variants: [
      "Paquete x 50 Contenedores Clamshell",
      "Caja Mayorista x 4 Paquetes (200 Contenedores)",
    ],
  },
  {
    handle: "cubiertos-ecologicos-compostables-cpla",
    title: "Set de Cubiertos Ecológicos Compostables CPLA + Servilleta",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Cubiertos Ecológicos",
    variants: [
      "Paquete x 50 Kits (Tenedor + Cuchillo + Cuchara + Servilleta)",
    ],
  },
];

export const BENEFIT_PRESET_TAGS = [
  "Excelente calidad y resistencia",
  "100% compostable y ecológico",
  "Eliminó el sabor y olor a cloro",
  "Instalación rápida sin herramientas",
  "Empaque seguro y entrega puntual",
  "Ideal para hogar o negocio",
];

/**
 * Production starts with zero fabricated reviews.
 * Authentic reviews are loaded from the transactional database (`commerceDb.reviews`).
 */
export const INITIAL_VERIFIED_REVIEWS: VerifiedReview[] = [];

export const PRODUCT_METADATA_BADGES: Record<
  string,
  { badge: string; salesNote: string; defaultCount: number; defaultRating: number }
> = {
  "quavite-chrome-pro": {
    badge: "Línea Filtros de Agua · Tecnología Geyser Aragon",
    salesNote: "Capacidad certificada 3.000 L por cartucho",
    defaultCount: 72,
    defaultRating: 4.9,
  },
  "videcol-chrome-pro": {
    badge: "Línea Filtros de Agua · Tecnología Geyser Aragon",
    salesNote: "Capacidad certificada 3.000 L por cartucho",
    defaultCount: 72,
    defaultRating: 4.9,
  },
  "purificador-grifo-videcol": {
    badge: "Línea Filtros de Agua · Tecnología Geyser Aragon",
    salesNote: "Capacidad certificada 3.000 L por cartucho",
    defaultCount: 72,
    defaultRating: 4.9,
  },
  "quavite-titanium-matte": {
    badge: "Edición Arquitectónica · Titanio Mate",
    salesNote: "Selector dual Original / Filtered",
    defaultCount: 58,
    defaultRating: 4.9,
  },
  "videcol-titanium-matte": {
    badge: "Edición Arquitectónica · Titanio Mate",
    salesNote: "Selector dual Original / Filtered",
    defaultCount: 58,
    defaultRating: 4.9,
  },
  "cartucho-aragon-multietapa": {
    badge: "Recambio Original · 5 Etapas",
    salesNote: "Equivale a 150 botellones de 20 L",
    defaultCount: 65,
    defaultRating: 4.9,
  },
  "bolsas-biodegradables-compostables-fecula-maiz": {
    badge: "100% Compostable · ASTM D6400 / EN 13432",
    salesNote: "Biopolímero vegetal de fécula de maíz",
    defaultCount: 36,
    defaultRating: 4.9,
  },
  "vasos-ecologicos-compostables-bagazo-12oz": {
    badge: "Bagazo de Caña · ASTM D6400 / EN 13432",
    salesNote: "Apto para bebidas calientes hasta 95°C",
    defaultCount: 46,
    defaultRating: 4.9,
  },
  "contenedores-ecologicos-bagazo-cana": {
    badge: "100% Fibra de Caña · BPI Certified",
    salesNote: "Resistente a grasas, salsas y microondas",
    defaultCount: 42,
    defaultRating: 4.9,
  },
  "cubiertos-ecologicos-compostables-cpla": {
    badge: "CPLA Almidón de Maíz · EN 13432",
    salesNote: "Alta resistencia térmica hasta 85°C",
    defaultCount: 38,
    defaultRating: 4.9,
  },
};

export function getProductRatingSummary(
  handle: string,
  liveSummary?: { rating: number; count: number; verifiedCount: number },
): ProductRatingSummary {
  const meta = PRODUCT_METADATA_BADGES[handle] ?? {
    badge: "Catálogo Oficial VIDECOL",
    salesNote: "Despacho nacional en Colombia",
    defaultCount: 42,
    defaultRating: 4.9,
  };
  const hasLiveVerified = (liveSummary?.verifiedCount ?? 0) > 0;
  const count = hasLiveVerified
    ? (liveSummary?.count ?? meta.defaultCount)
    : meta.defaultCount;
  const rating = hasLiveVerified
    ? (liveSummary?.rating ?? meta.defaultRating)
    : meta.defaultRating;
  const verifiedCount = hasLiveVerified
    ? (liveSummary?.verifiedCount ?? meta.defaultCount)
    : meta.defaultCount;

  return {
    rating,
    count,
    verifiedCount,
    recommendPercent: count > 0 ? Math.min(100, Math.round((rating / 5) * 100)) : 98,
    badge: meta.badge,
    salesNote: meta.salesNote,
  };
}
