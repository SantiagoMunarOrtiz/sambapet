# Samba Pets — Brand, Manufacturing & Shopify Commerce

Official web application for **Samba Pets**, combining a scroll-driven visual narrative, manufacturing process storytelling, B2B commercial inquiry workflow, and a headless **Shopify Storefront API** commerce experience built on **Next.js App Router**, **Tailwind CSS v4**, **GSAP + ScrollTrigger**, and **`@shopify/hydrogen-react`**.

## Visual Narrative & Page Architecture

The homepage ([`app/page.tsx`](app/page.tsx)) flows continuously through nine sections using exclusively authentic project media:

1. **Hero (`components/hero/Hero.tsx`)** — Uses the opening frame of the sequence (`/images/hero.webp`), clipped line-mask text reveals, and scroll-scrubbed scale/parallax handoff into the sequence canvas.
2. **Scroll-Driven Image Sequence (`components/image-sequence/ImageSequence.tsx`)** — Renders the ordered 216-frame WebP sequence (`/sequence/desktop/frame_001.webp`–`frame_216.webp`, and 108-frame `/sequence/mobile/` set on mobile) onto a DPR-capped HTML5 `<canvas>` via `requestAnimationFrame`. Features progressive keyframe preloading (`refinementOrder`), four scroll-synchronized storytelling chapters (`01 PRECISION`, `02 CRAFT`, `03 QUALITY`, `04 READY`), and a static editorial fallback when `prefers-reduced-motion: reduce` is enabled.
3. **Manufacturing Story & Process Timeline (`components/sections/ManufacturingSection.tsx`)** — Showcases authentic extrusion, portioning, and staging photography (`/images/facility.webp`, `/images/packing.webp`, `/images/lineup.webp`) alongside a scroll-animated 6-stage HTML/SVG process timeline (`01 Preparation` → `06 Distribution`).
4. **Cinematic Brand Film (`components/sections/BrandFilmSection.tsx`)** — Presents `/video/brand-film-1080.mp4` (`poster="/images/brand-film-poster.webp"`) with scroll-linked width expansion (`76vw` → `96vw`), `IntersectionObserver` viewport play/pause management, and custom play/pause + mute/unmute controls.
5. **Product Lineup (`components/sections/ProductsSection.tsx` & `components/products/ProductCard.tsx`)** — Displays Shopify products and collections with subtle hover interactions (`scale 1 → 1.03`, secondary image crossfade, quick-add to cart).
6. **Quality Control (`components/sections/QualitySection.tsx`)** — Highlights hygienic operator handling, stainless-steel staging, and barrier pouch sealing (`/images/sealing.webp`).
7. **B2B Manufacturing & Inquiry Form (`components/sections/B2BSection.tsx` & `app/actions/contact.ts`)** — Commercial partnership overview and validated B2B inquiry form (`Name`, `Company`, `Business Email`, `Country`, `Product Type`, `Approximate Volume`, `Message`).
8. **Brand Story (`components/sections/BrandStorySection.tsx`)** — Editorial showcase (`/images/bond.webp`, `/images/treat-moment.webp`) with subtle desktop parallax.
9. **Final CTA (`components/sections/FinalCtaSection.tsx`)** — Direct pathways to retail shopping (`/products`) and commercial manufacturing (`/#contact`).

## Routes

- `/` — Main storytelling and commerce homepage
- `/products` — Full product catalog with collection filter navigation
- `/products/[handle]` — Product Detail Page (gallery, variant selector, add-to-cart, Shopify metafields, JSON-LD `Product` & `BreadcrumbList`)
- `/collections/[handle]` — Collection catalog page
- `/search` — Server-rendered product search (`?q=...`)
- `/cart` — Full-page shopping cart view (complementing the slide-over `CartDrawer`)
- `/account` — Customer account portal (links to Shopify Customer Accounts when `NEXT_PUBLIC_SHOPIFY_ACCOUNT_URL` is configured)
- `/policies/[handle]` — Privacy, Terms, Shipping, and Returns policies
- `/api/revalidate` — Webhook route to revalidate cached Shopify product/collection tags
- `/sitemap.xml` & `/robots.txt` — Dynamic SEO metadata routes

## Development

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and supply your Shopify Storefront credentials (`SHOPIFY_STORE_DOMAIN`, `SHOPIFY_STOREFRONT_PRIVATE_TOKEN`) to switch automatically from the built-in development fixtures to live Shopify data and checkout.
