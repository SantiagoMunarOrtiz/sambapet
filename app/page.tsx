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
 * Homepage narrative flow — SAMBA PET:
 * 01. SECTION A — CINEMATIC BRAND INTRODUCTION (video-intro.mp4 16:9 / video-intro2.mp4 9:16 + 216 Frames)
 * 02. SECTION B — FEATURED PRODUCTS (Real product photography IMG_7036..IMG_7058)
 * 03. SECTION C — BRAND STORYTELLING (100% Natural · Libre de Carnaza · Macro Photography)
 * 04. SECTION D — CINEMATIC VIDEO SHOWCASE (16:9 Commercial Film + Technical Fichas)
 * 05. SECTION E — PRODUCT QUALITY & PRODUCTION (Real Plant Videos video1.mp4 & video2.mp4)
 * 06. INTERACTIVE DOG SIZING & DAILY PORTION CALCULATOR
 * 07. WHOLESALE MULTI-REFERENCE QUOTATION BUILDER
 * 08. VERIFIED BUYER REVIEWS (6 Verified Reviews)
 * 09. SECTION F — FINAL CONVERSION EXPERIENCE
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
      <BrandStorySection />
      <BrandFilmSection />
      <ManufacturingSection />
      <QualitySection />
      <B2BSection />
      <ReviewsSection />
      <FinalCtaSection />
    </>
  );
}
