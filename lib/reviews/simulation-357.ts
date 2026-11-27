import type { BusinessLine, CustomerReview } from "@/lib/commerce/types";

/**
 * Isolated QA / Development / Staging Customer Review Simulation Environment (`TEST DATA`).
 *
 * SECURITY & INTEGRITY GUARANTEES FOR SAMBA PET:
 * - In Samba Pet production and storefront, every new SKU starts with ZERO (0) reviews
 *   until authentic buyer reviews are submitted against verified orders.
 * - `generateStorefrontReviews357(existingDbReviews)` returns ONLY authentic published
 *   customer reviews stored in `db.reviews` (0 initially).
 * - `generateSyntheticTestReviews357()` generates isolated QA fixtures (`isTestData: true`,
 *   `verifiedPurchase: false`) strictly for automated QA stress tests.
 */

interface SimulatedProductSpec {
  productId: string;
  productHandle: string;
  productTitle: string;
  businessLine: BusinessLine;
  category: string;
  variants: string[];
  fiveStarCount: number;
  fourStarCount: number;
  threeStarCount: number;
  twoStarCount: number;
  oneStarCount: number;
}

const PRODUCT_SPECS: SimulatedProductSpec[] = [
  {
    productId: "prod-fil-001",
    productHandle: "galletas-de-higado-samba-pet",
    productTitle: "Galletas de Hígado Horneadas para Perros · Samba Pet",
    businessLine: "WATER_FILTERS",
    category: "Snacks y Galletas",
    variants: [
      "Bolsa Doypack Resellable x 200 g (1 Unidad · ~45 Galletas)",
      "Pack Ahorro x 3 Bolsas (600 g · Contiene 3 Unidades de 200 g)",
      "Caja Mayorista x 12 Bolsas (2,4 kg · Contiene 12 Unidades de 200 g)",
    ],
    fiveStarCount: 150,
    fourStarCount: 10,
    threeStarCount: 0,
    twoStarCount: 1,
    oneStarCount: 1,
  },
  {
    productId: "prod-car-001",
    productHandle: "alimento-seco-horneado-perros-samba-pet",
    productTitle: "Alimento Seco Balanceado Horneado para Perros · Samba Pet",
    businessLine: "WATER_FILTERS",
    category: "Alimento Seco",
    variants: [
      "Bolsa Doypack x 1 kg · Razas Medianas y Grandes (Croqueta 14 mm · 1 Unidad)",
      "Caja Mayorista x 10 Bolsas (10 kg · Contiene 10 Unidades de 1 kg)",
    ],
    fiveStarCount: 110,
    fourStarCount: 6,
    threeStarCount: 0,
    twoStarCount: 1,
    oneStarCount: 1,
  },
  {
    productId: "prod-eco-001",
    productHandle: "pouch-dispensador-hermetico-paseo-samba-pet",
    productTitle: "Alimento Seco Horneado Cachorros y Razas Pequeñas · Samba Pet",
    businessLine: "WATER_FILTERS",
    category: "Alimento Seco",
    variants: [
      "Bolsa Doypack x 500 g · Croqueta Pequeña 9 mm (1 Unidad)",
      "Bolsa Doypack x 1,5 kg · Ahorro Mensual (Contiene 3 Unidades de 500 g)",
    ],
    fiveStarCount: 73,
    fourStarCount: 4,
    threeStarCount: 0,
    twoStarCount: 0,
    oneStarCount: 0,
  },
];

let cachedSimulationReviews: CustomerReview[] | null = null;

export function generateSyntheticTestReviews357(): CustomerReview[] {
  if (cachedSimulationReviews) return cachedSimulationReviews;

  const results: CustomerReview[] = [];
  let seq = 1;
  const baseMs = Date.parse("2026-11-24T16:00:00.000Z");

  const buildReview = (spec: SimulatedProductSpec, rating: 1 | 2 | 3 | 4 | 5, idxInGroup: number): CustomerReview => {
    const idNum = String(seq).padStart(3, "0");
    const variantTitle = spec.variants[seq % spec.variants.length]!;
    const createdAt = new Date(baseMs - seq * 5 * 3600 * 1000).toISOString();
    const review: CustomerReview = {
      id: `test-sim-rev-${idNum}`,
      productId: spec.productId,
      productHandle: spec.productHandle,
      productTitle: spec.productTitle,
      variantTitle,
      businessLine: spec.businessLine,
      category: spec.category,
      rating,
      title: `[TEST DATA] Opinión de prueba QA #${idNum} (${spec.productTitle})`,
      comment: `Registro sintético de prueba QA #${idNum} (${idxInGroup + 1}) para validar paginación y aislamiento de datos de prueba en Samba Pet.`,
      customerDisplayName: `Comprador QA ${idNum} (TEST DATA)`,
      customerEmail: `qa.sim.${idNum}@test-simulation.sambapet.co`,
      city: "Bogotá D.C.",
      orderId: null,
      orderNumber: null,
      orderItemId: null,
      verifiedPurchase: false,
      isTestData: true,
      status: "PUBLISHED",
      photoUrl: null,
      photoCaption: null,
      helpfulCount: (seq * 3) % 19,
      createdAt,
      updatedAt: createdAt,
    };
    seq += 1;
    return review;
  };

  for (const spec of PRODUCT_SPECS) {
    for (let i = 0; i < spec.fiveStarCount; i++) results.push(buildReview(spec, 5, i));
    for (let i = 0; i < spec.fourStarCount; i++) results.push(buildReview(spec, 4, i));
    for (let i = 0; i < spec.threeStarCount; i++) results.push(buildReview(spec, 3, i));
    for (let i = 0; i < spec.twoStarCount; i++) results.push(buildReview(spec, 2, i));
    for (let i = 0; i < spec.oneStarCount; i++) results.push(buildReview(spec, 1, i));
  }

  cachedSimulationReviews = results;
  return results;
}

export function computeSimulation357Stats() {
  const all = generateSyntheticTestReviews357();
  const total = all.length;
  const fiveStars = all.filter((r) => r.rating === 5).length;
  const fourStars = all.filter((r) => r.rating === 4).length;
  const threeStars = all.filter((r) => r.rating === 3).length;
  const twoStars = all.filter((r) => r.rating === 2).length;
  const oneStars = all.filter((r) => r.rating === 1).length;
  const sum = all.reduce((acc, r) => acc + r.rating, 0);
  const rawAvg = total > 0 ? sum / total : 0;
  const average = total > 0 ? Number(rawAvg.toFixed(1)) : 0;

  return {
    total,
    fiveStars,
    fourStars,
    threeStars,
    twoStars,
    oneStars,
    sum,
    average,
    allMarkedTestData: all.every((r) => r.isTestData === true),
    noneMarkedVerifiedPurchase: all.every((r) => r.verifiedPurchase === false),
  };
}

/**
 * Returns ONLY authentic published reviews from `existingDbReviews` (excluding any
 * synthetic/test records). Every new SKU in Samba Pet starts with 0 reviews until
 * real buyers submit verified reviews.
 */
export function generateStorefrontReviews357(
  existingDbReviews?: CustomerReview[],
): CustomerReview[] {
  return (existingDbReviews ?? [])
    .filter(
      (r) =>
        !r.id.startsWith("test-sim-rev-") &&
        !r.id.startsWith("videcol-rev-") &&
        !r.isTestData &&
        r.status === "PUBLISHED",
    )
    .map((r) => ({
      ...r,
      customerEmail: "",
      orderId: null,
      orderItemId: null,
      orderNumber: null,
    }));
}
