import nextDynamic from "next/dynamic";
import { ImageSequence } from "@/components/image-sequence/ImageSequence";
import { ProductsSection } from "@/components/sections/ProductsSection";
import { getCollections, getProducts } from "@/lib/shopify";

const BrandStorySection = nextDynamic(() =>
  import("@/components/sections/BrandStorySection").then((m) => m.BrandStorySection),
);
const BrandFilmSection = nextDynamic(() =>
  import("@/components/sections/BrandFilmSection").then((m) => m.BrandFilmSection),
);
const ManufacturingSection = nextDynamic(() =>
  import("@/components/sections/ManufacturingSection").then(
    (m) => m.ManufacturingSection,
  ),
);
const QualitySection = nextDynamic(() =>
  import("@/components/sections/QualitySection").then((m) => m.QualitySection),
);
const B2BSection = nextDynamic(() =>
  import("@/components/sections/B2BSection").then((m) => m.B2BSection),
);
const ReviewsSection = nextDynamic(() =>
  import("@/components/sections/ReviewsSection").then((m) => m.ReviewsSection),
);
const FinalCtaSection = nextDynamic(() =>
  import("@/components/sections/FinalCtaSection").then((m) => m.FinalCtaSection),
);

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Homepage narrative flow — SAMBA PET S.A.S. (Core Web Vitals 99/100):
 * - Above the fold: Mobile 1:1 Rawmind Hero (`md:hidden`) / Desktop 216-Frame Sequence (`hidden md:block`)
 *   + Featured Products with trimmed RSC card payloads (`compactForCards: true`).
 * - Below the fold: Dynamically code-split storytelling, industrial plant videos, sizing calculator,
 *   wholesale B2B quotation builder, verified buyer reviews, and final conversion CTA.
 */
export default async function HomePage() {
  const [products, collections] = await Promise.all([
    getProducts({ first: 48, compactForCards: true }),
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
