import { ImageSequence } from "@/components/image-sequence/ImageSequence";
import { B2BSection } from "@/components/sections/B2BSection";
import { BrandFilmSection } from "@/components/sections/BrandFilmSection";
import { BrandStorySection } from "@/components/sections/BrandStorySection";
import { FinalCtaSection } from "@/components/sections/FinalCtaSection";
import { ManufacturingSection } from "@/components/sections/ManufacturingSection";
import { ProductsSection } from "@/components/sections/ProductsSection";
import { QualitySection } from "@/components/sections/QualitySection";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { getCollections, getProducts } from "@/lib/shopify";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Homepage narrative flow — Quavite:
 * 01. OPENING 3D WATER FILTER SEQUENCE & HERO
 * 02. MULTI-STAGE FILTRATION ARCHITECTURE & TIMELINE
 * 03. KITCHEN EXPERIENCE FILM
 * 04. PURIFIERS & ARAGON CARTRIDGES
 * 05. VERIFIED REVIEWS & SOCIAL PROOF
 * 06. QUALITY & CERTIFICATION STANDARDS
 * 07. B2B & HORECA SOLUTIONS
 * 08. BRAND MISSION & OFFICIAL SOCIAL NETWORKS
 * 09. FINAL CTA
 */
export default async function HomePage() {
  const [products, collections] = await Promise.all([
    getProducts({ first: 48 }),
    getCollections(),
  ]);

  return (
    <>
      <ImageSequence />
      <ManufacturingSection />
      <BrandFilmSection />
      <ProductsSection products={products} collections={collections} />
      <ReviewsSection />
      <QualitySection />
      <B2BSection />
      <BrandStorySection />
      <FinalCtaSection />
    </>
  );
}
