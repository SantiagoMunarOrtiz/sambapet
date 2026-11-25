import { ImageSequence } from "@/components/image-sequence/ImageSequence";
import { BrandFilmSection } from "@/components/sections/BrandFilmSection";
import { FinalCtaSection } from "@/components/sections/FinalCtaSection";
import { ManufacturingSection } from "@/components/sections/ManufacturingSection";
import { ProductsSection } from "@/components/sections/ProductsSection";
import { QualitySection } from "@/components/sections/QualitySection";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { getCollections, getProducts } from "@/lib/shopify";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Homepage narrative flow — VIDECOL:
 * 01. OPENING 3D WATER FILTER SEQUENCE & HERO
 * 02. MULTI-STAGE FILTRATION ARCHITECTURE & TIMELINE
 * 03. LAB STUDIES & LIVE FILTRATION VIDEO
 * 04. PURIFIERS & ARAGON CARTRIDGES
 * 05. VERIFIED REVIEWS & SOCIAL PROOF
 * 06. QUALITY, BACTERIA & CHLORINE EVIDENCE TABS + WATER JUG CALCULATOR
 * 07. FINAL CTA
 */
export default async function HomePage() {
  const [products, collections] = await Promise.all([
    getProducts({ first: 48 }),
    getCollections(),
  ]);

  return (
    <>
      <ImageSequence />
      <ProductsSection products={products} collections={collections} />
      <ReviewsSection />
      <BrandFilmSection />
      <ManufacturingSection />
      <QualitySection />
      <FinalCtaSection />
    </>
  );
}
