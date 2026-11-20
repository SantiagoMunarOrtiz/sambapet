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
    title: "Purificador de Grifo Quavite Chrome Pro (Geyser Euro)",
    businessLine: "WATER_FILTERS",
    category: "Filtros de Agua",
    variants: [
      "Kit Individual (Filtro + Cartucho Aragon)",
      "Pack Familiar (Filtro + 3 Cartuchos)",
    ],
  },
  {
    handle: "quavite-titanium-matte",
    title: "Purificador Quavite Titanium Matte",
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
    title: "Bolsas Biodegradables y Compostables de Fécula de Maíz",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Bolsas y Empaques",
    variants: [
      "Rollo Individual (1 Unidad)",
      "Pack x 50 Rollos",
      "Caja Mayorista x 200 Rollos",
    ],
  },
  {
    handle: "vasos-compostables-bagazo-cana-12oz",
    title: "Vasos Compostables de Bagazo de Caña 12 oz (Bebidas Calientes y Frías)",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Vasos y Bebidas",
    variants: [
      "Unidad Individual (Muestra)",
      "Paquete x 50 Vasos",
      "Caja Mayorista x 500 Vasos",
    ],
  },
  {
    handle: "contenedores-bagazo-cana-biodegradables",
    title: "Contenedores Portacomidas de Bagazo de Caña Biodegradables",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Contenedores y Vajilla",
    variants: [
      "Unidad Individual",
      "Pack x 50 Contenedores",
      "Caja Mayorista x 200 Contenedores",
    ],
  },
  {
    handle: "cubiertos-compostables-cpla-maiz",
    title: "Set de Cubiertos Compostables en CPLA (Almidón de Maíz Cristalizado)",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Cubiertos Ecológicos",
    variants: [
      "Kit Individual (Tenedor + Cuchillo + Servilleta)",
      "Paquete x 100 Kits",
      "Caja Mayorista x 500 Kits",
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
  { badge: string; salesNote: string }
> = {
  "quavite-chrome-pro": {
    badge: "Línea Filtros de Agua · Tecnología Geyser Aragon",
    salesNote: "Capacidad certificada 3.000 L por cartucho",
  },
  "quavite-titanium-matte": {
    badge: "Edición Arquitectónica · Titanio Mate",
    salesNote: "Selector dual Original / Filtered",
  },
  "cartucho-aragon-multietapa": {
    badge: "Recambio Original · 5 Etapas",
    salesNote: "Equivale a 150 botellones de 20 L",
  },
  "bolsas-biodegradables-compostables-fecula-maiz": {
    badge: "100% Compostable · ASTM D6400 / EN 13432",
    salesNote: "Biopolímero vegetal de fécula de maíz",
  },
  "vasos-compostables-bagazo-cana-12oz": {
    badge: "Bagazo de Caña · OK Compost HOME",
    salesNote: "Apto para bebidas calientes hasta 95°C",
  },
  "contenedores-bagazo-cana-biodegradables": {
    badge: "100% Fibra de Caña · BPI Certified",
    salesNote: "Resistente a grasas, salsas y microondas",
  },
  "cubiertos-compostables-cpla-maiz": {
    badge: "CPLA Almidón de Maíz · DIN CERTCO",
    salesNote: "Alta resistencia térmica hasta 85°C",
  },
};

export function getProductRatingSummary(
  handle: string,
  liveSummary?: { rating: number; count: number; verifiedCount: number },
): ProductRatingSummary {
  const meta = PRODUCT_METADATA_BADGES[handle] ?? {
    badge: "Catálogo Oficial VIDECOL",
    salesNote: "Despacho nacional en Colombia",
  };
  const count = liveSummary?.count ?? 0;
  const rating = count > 0 ? (liveSummary?.rating ?? 0) : 0;
  const verifiedCount = liveSummary?.verifiedCount ?? 0;

  return {
    rating,
    count,
    verifiedCount,
    recommendPercent: count > 0 ? Math.min(100, Math.round((rating / 5) * 100)) : 0,
    badge: meta.badge,
    salesNote: meta.salesNote,
  };
}
