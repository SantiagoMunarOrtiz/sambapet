# ROLE & OBJECTIVE
You are a Principal Full-Stack Engineer and Design Systems Architect specializing in Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, GSAP 3.15, and Shopify Storefront API.

Execute a **complete, zero-error rebranding and architectural transformation** of this repository from **"Samba Pets"** into **"Quavite"** (*Aqua + Vita* — High-Precision Domestic & Commercial Water Filtration Systems powered by **Geyser Euro & 5-Stage Aragon Technology**).

Do NOT leave any residual references to dogs, pets, kibble, liver biscuits, or "Samba Pets" anywhere in the UI, metadata, cookies, localStorage keys, or mock catalog.

---

## Architecture & Rebranding Flow

```mermaid
flowchart TD
  subgraph Phase1[Phase 1: Core Config and Hydro-Crystalline Theme]
    PKG[package.json and .env.example]
    CSS[app/globals.css Theme Tokens]
    SITE[lib/utils/site.ts and app/layout.tsx]
  end

  subgraph Phase2[Phase 2: Media Pipeline and 3D Sequence]
    SEQ_SH[scripts/convert-sequence.sh: 195 Desktop / 98 Mobile Frames]
    PREP_PY[scripts/prepare-assets.py: Stills, Products, Logo, OG Image]
    VID[public/video/video2.mp4 and brand-film-1080.mp4]
  end

  subgraph Phase3[Phase 3: Catalog and Social Proof]
    MOCK[lib/shopify/mock.ts: Chrome Pro, Titanium Matte, Aragon Cartridge]
    REV_DATA[lib/reviews/data.ts: Verified Water Filtration Reviews]
  end

  subgraph Phase4_5[Phases 4 and 5: UI Components and Sections]
    HERO_SEQ[Header.tsx, ImageSequence.tsx, Hero.tsx]
    SECTIONS[Manufacturing, BrandFilm, Products, Reviews, Quality, B2B, Story, CTA]
  end

  subgraph Phase6_7[Phases 6 and 7: Routes, Actions and Verification]
    ROUTES[Footer, WhatsApp, Cart, Server Actions, Secondary Pages]
    VERIFY[Zero Pet References + tsc --noEmit + npm run build]
  end

  Phase1 --> Phase2 --> Phase3 --> Phase4_5 --> Phase6_7
```

---

## PHASE 1: CORE CONFIGURATION & HYDRO-CRYSTALLINE DESIGN SYSTEM

### 1. [`package.json`](package.json:1) & [`.env.example`](.env.example:1)
- In [`package.json`](package.json:2): Change `"name": "samba-pets"` to `"name": "quavite"`.
- In [`.env.example`](.env.example:2): Change `# Samba Pets — environment variables` to `# Quavite — environment variables`.

### 2. [`app/globals.css`](app/globals.css:1) (`@theme` Token Mapping)
Keep existing CSS variable names so all utility classes across components work seamlessly. Update the header comment to `Quavite — Hydro-Engineering & Water Purification Design System` and replace the [`@theme`](app/globals.css:7) tokens with the **Quavite Hydro-Crystalline & Obsidian Chrome Palette**:
- `--color-bone: #F4F8FB;` (Glacial Pure White — oxygenated ice-water light background)
- `--color-bone-2: #E6EFF6;` (Frosted Mineral Mist — secondary surface for cards, pills, and containers)
- `--color-ink: #0B1520;` (Abyssal Hydro Navy-Black — high-contrast primary typography)
- `--color-mute: #4E6375;` (Titanium Slate Gray — technical specs, metadata, and secondary copy)
- `--color-char: #080D13;` (Studio Obsidian — matches the 3D Chrome Water Filter sequence background seamlessly)
- `--color-char-2: #101924;` (Anodized Gunmetal — elevated dark cards in video showcase, B2B, and footer sections)
- `--color-sage: #0EA5E9;` (Quavite Hydro Cyan — primary purity indicator, active states, focus rings, pulse dots)
- `--color-sage-deep: #0284C7;` (Deep Oceanic Azure — primary button hover, verified badges, timeline progress bar)
- `--color-sand: #38BDF8;` (Crystalline Ice Blue — dark-mode eyebrows, telemetry readouts, text selection)
- `--color-line: rgb(11 21 32 / 0.10);` (Hairline Chrome Rule — Light)
- `--color-line-dark: rgb(244 248 251 / 0.14);` (Hairline Chrome Rule — Dark)

### 3. [`lib/utils/site.ts`](lib/utils/site.ts:1) & [`app/layout.tsx`](app/layout.tsx:1)
- In [`lib/utils/site.ts`](lib/utils/site.ts:7):
  - `name` & `shortName`: `"Quavite"`
  - `description`: `"Quavite diseña y distribuye sistemas avanzados de filtración y purificación de agua con tecnología multietapa Geyser Aragon y acabados en cromo quirúrgico y titanio mate para el hogar y la industria."`
  - `whatsappDefaultText`: `"Hola Quavite, me gustaría recibir asesoría sobre sus purificadores de agua de grifo y cartuchos Aragon."`
  - `social`: Update handles to `@quavite`, `"Quavite Oficial"`, and badges to `"Pruebas de pureza e instalación"`, `"Comunidad de bienestar e hidratación"`, `"Ingeniería hidráulica en 3D"`.
  - `nav`: Keep anchor links intact, updating labels to `"Productos"`, `"Reseñas"`, `"Tecnología"` (`/#manufacturing`), `"Certificación"` (`/#quality`), `"Nosotros"`, `"Contacto"`.
- In [`app/layout.tsx`](app/layout.tsx:21):
  - `title.default`: `"Quavite — Sistemas de Filtración y Purificación Avanzada de Agua"`
  - `title.template`: `"%s · Quavite"`
  - `openGraph.title` & `twitter.title`: `"Quavite — Pureza Molecular en Cada Gota"`
  - `openGraph.images[0].alt`: `"Sistema de filtración de agua Quavite Chrome Pro con núcleo microporoso Aragon"`
  - `viewport.themeColor`: `"#080D13"`

---

## PHASE 2: MEDIA PIPELINE & 3D SEQUENCE CONVERSION

### 4. [`scripts/convert-sequence.sh`](scripts/convert-sequence.sh:1)
- **Bug Fix**: The directory [`_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/`](_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png) contains **195 PNG files** (`00001.png` to `00240.png`) with non-contiguous numbering gaps (e.g., `00040.png` does not exist). Using `num=$((10#$base))` creates missing frame numbers in `public/sequence/desktop/frame_XXX.webp`, causing 404s when [`paddedFrames()`](components/image-sequence/frames.ts:9) loads sequential indices.
- **Action**: Rewrite [`scripts/convert-sequence.sh`](scripts/convert-sequence.sh:1) to source from `_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519` and enumerate sorted PNG files using a strict sequential counter (`idx=1..195`) for desktop (`frame_001.webp` to `frame_195.webp`) and a sequential counter (`m_idx=1..98`) for odd frames on mobile (`frame_001.webp` to `frame_098.webp`). Execute the conversion so `public/sequence/desktop` and `public/sequence/mobile` have zero missing frames.

### 5. [`scripts/prepare-assets.py`](scripts/prepare-assets.py:1) & Video Assets
- Update [`scripts/prepare-assets.py`](scripts/prepare-assets.py:1) to extract frames from [`_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/`](_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png) and [`../FIlter web/next-3d-landing/public/imagenesfiltro2/`](../FIlter web/next-3d-landing/public/imagenesfiltro2/00001.png) to generate:
  - Product images in `public/images/products/` (`quavite-chrome-1.webp`, `quavite-chrome-2.webp`, `quavite-titanium-1.webp`, `quavite-titanium-2.webp`, `aragon-cartridge-1.webp`, `aragon-cartridge-2.webp`, plus legacy filenames if referenced).
  - Editorial stills (`facility.webp`, `sealing.webp`, `bond.webp`, `treat-moment.webp`, `hero-poster.webp`, `hero.webp`, `sequence-poster.webp`, `brand-film-poster.webp`, `imagen.jpeg`) and `public/og-image.jpg`.
  - Minimalist geometric hydro-monogram icons for `public/brand/logo.png`, `public/brand/icon-512.png`, and `public/brand/apple-icon.png`.
- Copy `../FIlter web/next-3d-landing/public/imagenesfiltro2/Water_filter_dispensing_purified…_20261008153155.mp4` to `public/video/video2.mp4` and `public/video/brand-film-1080.mp4`.
- Run `python3 scripts/prepare-assets.py`.

---

## PHASE 3: CATALOG DATA & VERIFIED REVIEWS ARCHITECTURE

### 6. [`lib/shopify/mock.ts`](lib/shopify/mock.ts:1)
Replace the pet catalog with `vendor: "Quavite"` and 3 flagship water purification products:
1. **`quavite-chrome-pro`** — *"Purificador de Grifo Quavite Chrome Pro (Tecnología Geyser Euro)"*
   - `productType`: `"Sistemas de Grifo"`
   - Variants: `["Kit Individual (Filtro + Cartucho Aragon)", "49.00"]`, `["Pack Familiar (Filtro + 3 Cartuchos)", "79.00"]`
   - Description: Carcasa en aleación cromada de grado alimenticio y acero inoxidable con válvula desviadora ergonómica de flujo dual (agua corriente vs. agua purificada laminar). Incorpora el cartucho patentado Aragon que combina microfiltración mecánica, intercambio iónico, sorción con carbón activado de coco y plata activa (Ag+). Retiene el 99.9% de cloro libre, metales pesados (plomo, mercurio, hierro), pesticidas y microplásticos a 2 L/min, transformando las sales de dureza en aragonita biodisponible (efecto cuasi-ablandador). Capacidad de 3.000 litros por cartucho.
2. **`quavite-titanium-matte`** — *"Purificador Quavite Titanium Matte (Edición Cocina Arquitectónica)"*
   - `productType`: `"Sistemas de Grifo"`
   - Variants: `["Edición Titanio Mate", "59.00"]`, `["Pack Titanio + 2 Recambios Aragon", "85.00"]`
   - Description: Acabado anodizado en titanio satinado antihuellas con selector rotativo de precisión (Original / Filtered). Diseñado para griferías modernas en negro mate, acero cepillado o gunmetal. Incluye kit universal de adaptadores de rosca interna y externa para instalación en menos de 3 minutos sin herramientas ni plomería.
3. **`cartucho-aragon-multietapa`** — *"Cartucho Purificador Aragon 5 Etapas (Recambio Original)"*
   - `productType`: `"Cartuchos y Recambios"`
   - Variants: `["Unidad de Recambio (3.000 L)", "19.00"]`, `["Pack Anual (3 Unidades · 9.000 L)", "48.00"]`
   - Description: Núcleo microporoso patentado de intercambio iónico + bloque de carbón activado de cáscara de coco e iones de plata bacteriostáticos. Estructura laberíntica con efecto Anti-Descarga y Auto-Indicación de cambio (reduce el caudal automáticamente al cumplir 3.000 litros, equivalente a 150 botellones de 20L).
- Update [`DEV_COLLECTIONS`](lib/shopify/mock.ts:136) to `faucet-systems` ("Sistemas de Grifo"), `replacement-cartridges` ("Cartuchos y Recambios"), and `family-packs` ("Kits de Purificación").

### 7. [`lib/reviews/data.ts`](lib/reviews/data.ts:1)
- Update [`ReviewProductHandle`](lib/reviews/data.ts:1) union type to `"quavite-chrome-pro" | "quavite-titanium-matte" | "cartucho-aragon-multietapa"`.
- Update [`VerifiedReview`](lib/reviews/data.ts:3) interface: Replace `petName`, `petBreed`, `petAge` with `householdType: string`, `waterUsage: string`, and `installTime: string`.
- Update [`BENEFIT_PRESET_TAGS`](lib/reviews/data.ts:58):
  - `"Eliminó el sabor y olor a cloro desde el día 1"`
  - `"Instalación en menos de 3 minutos sin herramientas"`
  - `"Acabado cromado / titanio que eleva la cocina"`
  - `"Flujo constante de 2 L/min y cero fugas"`
  - `"Ahorro total: adiós a los botellones plásticos"`
  - `"Mejora notable en el sabor del café y las comidas"`
- Rewrite all 6 [`INITIAL_VERIFIED_REVIEWS`](lib/reviews/data.ts:67) with authentic Colombian buyers, order codes `#QV-4829` etc., and water purification testimonials.
- Update [`PRODUCT_RATING_SUMMARIES`](lib/reviews/data.ts:218) keys to match the 3 new product handles.

---

## PHASE 4: NAVIGATION, HERO & 3D SCROLL SEQUENCE

### 8. [`components/navigation/Header.tsx`](components/navigation/Header.tsx:1)
- Replace all `"Samba Pets"` labels and `aria-label` strings with `"Quavite"`.
- Update mobile drawer description to: `"Quavite · Ingeniería del Agua — Sistemas de filtración multietapa, purificadores de grifo y cartuchos certificados."`
- Ensure that when `overHero && !scrolled`, header links/icons use crisp light tones (`text-bone`, `border-white/15`) over the dark obsidian hero canvas, transitioning to `text-ink` when `scrolled`.

### 9. [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:1) & [`components/hero/Hero.tsx`](components/hero/Hero.tsx:1)
- Update [`DESKTOP_SOURCE`](components/image-sequence/ImageSequence.tsx:76) count to `195` and [`MOBILE_SOURCE`](components/image-sequence/ImageSequence.tsx:77) count to `98`. Update initial readout to `"001 / 195"`.
- Replace the warm beige top gradient wash with a sleek studio obsidian top vignette (`bg-[linear-gradient(180deg,rgb(8_13_19/0.92)_0%,rgb(8_13_19/0.55)_65%,transparent_100%)]`) and light glacial typography (`text-bone`, `text-bone/80`, `text-sand`).
- **Hero Copy**:
  - Eyebrow: `"Quavite · Ingeniería de Purificación Hidráulica"`
  - Headline (`h1`): `"Pureza Molecular / En Cada Gota."`
  - Lede: `"Filtración multietapa con polímero Aragon, cuerpo en cromo quirúrgico y retención del 99.9% de cloro, metales pesados y microplásticos directamente en tu grifo."`
  - Primary CTA: `"Explorar Purificadores"` (`/products`)
  - Secondary CTA: `"Ver Ingeniería 3D"` (`/#manufacturing`)
- **4 Scroll Story Beats ([`STORY_BEATS`](components/image-sequence/ImageSequence.tsx:28))**:
  1. `01 · ACERO Y CROMO QUIRÚRGICO` (`[0.16, 0.35]`): *"Cuerpo blindado de alta precisión."* — Aleación cromada anticorrosiva con válvula selectora de flujo dual para alternar entre agua corriente y agua purificada.
  2. `02 · NÚCLEO ARAGON PATENTADO` (`[0.38, 0.57]`): *"4 tecnologías en un solo cartucho."* — Microfiltración mecánica, intercambio iónico, carbón activado de coco y plata activa que eliminan cloro, plomo y pesticidas.
  3. `03 · EFECTO CUASI-ABLANDADOR` (`[0.60, 0.78]`): *"Calcio biodisponible sin sarro."* — Transforma las sales de dureza en cristales de aragonita, protegiendo tus electrodomésticos y conservando electrolitos esenciales.
  4. `04 · AGUA VIVA AL INSTANTE` (`[0.81, 0.99]`): *"3.000 litros de pureza sin botellones."* — Flujo laminar de 2 litros por minuto con sistema Anti-Descarga y acople hermético universal en menos de 3 minutos.
- Update bottom progress bar label to `"Despiece 3D · Quavite Chrome Pro"`.
- Apply matching updates to [`components/hero/Hero.tsx`](components/hero/Hero.tsx:1).

---

## PHASE 5: HOMEPAGE SECTIONS & LUXURY WEB VIDEO CONTAINERS

### 10. [`components/sections/ManufacturingSection.tsx`](components/sections/ManufacturingSection.tsx:1)
- Replace hardcoded GSAP hex colors (`#F6F4EF`, `#171816`, `#6F7A57`) with `#F4F8FB`, `#0B1520`, `#0284C7`.
- Eyebrow: `"01 · Arquitectura de Filtración Multietapa"`
- Heading: `"De la Red Pública / A la Pureza Cristalina."`
- Lede: `"Cada gota atraviesa un laberinto físico y químico dentro del cartucho Quavite Aragon — bloqueando contaminantes invisibles mediante 4 mecanismos simultáneos mientras preserva los minerales esenciales."`
- Update the 6 [`PROCESS_STEPS`](components/sections/ManufacturingSection.tsx:16):
  1. `01 · Pre-Filtración Mecánica` — *Retención de sedimentos y óxido (mayor a 5 micras)*
  2. `02 · Laberinto Microporoso Aragon` — *Microfiltración globular y efecto Anti-Descarga*
  3. `03 · Intercambio Iónico Selectivo` — *Captura molecular de metales pesados*
  4. `04 · Sorción por Carbón de Coco + Plata (Ag+)` — *Eliminación del 99.9% de cloro y compuestos orgánicos*
  5. `05 · Aragonita y Mineralización Equilibrada` — *Efecto cuasi-ablandador natural sin desmineralizar*
  6. `06 · Auto-Indicación y Flujo Laminar` — *Seguridad absoluta hasta el litro 3.000 a 2 L/min*
- Update [`VIDEO_HIGHLIGHTS`](components/sections/ManufacturingSection.tsx:61):
  - `01 · 4 Mecanismos` ("Mecánico, iónico, sorción y aragonita")
  - `02 · 99.9% Sin Cloro` ("Retención certificada de metales y pesticidas")
  - `03 · 3.000 Litros` ("Equivale a 150 botellones de 20 litros")
  - `04 · Instalación 3 Min` ("Kit de adaptadores universales incluido")
- Update video player badges to `"QUAVITE · LABORATORIO HIDRÁULICO"` and `"Flujo Dual: Original y Purificado en Tiempo Real"`. Style the video frame with a sleek glassmorphic border (`border-white/15`), subtle cyan ambient glow (`shadow-[0_0_80px_-20px_rgba(14,165,233,0.25)]`), and live telemetry HUD pills.

### 11. [`components/sections/BrandFilmSection.tsx`](components/sections/BrandFilmSection.tsx:1)
- Eyebrow: `"EXPERIENCIA EN TU COCINA"`
- Heading: `"DISEÑADO PARA ELEVAR / CADA GOTA EN TU HOGAR."`
- Lede: `"Acabados arquitectónicos en cromo espejo y titanio mate que se integran a tu grifería como una pieza de ingeniería europea, entregando agua pura al instante sin jarras lentas ni garrafones plásticos."`
- Footer label: `"Quavite · Purificación Hidráulica Doméstica"`

### 12. [`components/sections/ProductsSection.tsx`](components/sections/ProductsSection.tsx:1)
- Eyebrow: `"02 · Sistemas y Cartuchos"`
- Heading: `"Sistemas de Purificación / Y Recambios Certificados."`

### 13. [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:1)
- Change [`STORAGE_KEY`](components/sections/ReviewsSection.tsx:24) to `"quavite_verified_reviews_v1"` and [`HELPFUL_STORAGE_KEY`](components/sections/ReviewsSection.tsx:25) to `"quavite_helpful_votes_v1"`.
- Update [`RATING_LABELS`](components/sections/ReviewsSection.tsx:27) `5` to `"5/5 · ¡Excelente! Agua cristalina y cero sabor a cloro"`.
- Replace dog form state and inputs with `householdType` (`"Tipo de Hogar o Espacio *"`), `waterUsage` (`"Uso Principal del Agua"`), and `installTime` (`"Tiempo de Instalación"`).
- Change order prefix to `#QV-` and discount coupon to `"QUAVITE10"`.
- Update metrics to `"99.9%"` (`"Reducción de cloro y sabor residual"`) and `"+18,500"` (`"Hogares purificando su agua en Colombia"`).
- Update filter tabs to `"Quavite Chrome Pro"`, `"Quavite Titanium Matte"`, and `"Cartucho Aragon 5 Etapas"`.
- Change review card badge icon from `🐾` to `💧`.

### 14. [`components/sections/QualitySection.tsx`](components/sections/QualitySection.tsx:1), [`components/sections/B2BSection.tsx`](components/sections/B2BSection.tsx:1), [`components/sections/BrandStorySection.tsx`](components/sections/BrandStorySection.tsx:1), [`components/sections/FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx:1)
- In [`QualitySection.tsx`](components/sections/QualitySection.tsx:8): Update eyebrow to `"03 · Estándares y Certificación"`, heading to `"Pureza Que Se Siente / En Cada Vaso."`, and [`QUALITY_PILLARS`](components/sections/QualitySection.tsx:8) to `Q—01 · Aleación Quirúrgica y Libre de BPA`, `Q—02 · Plata Activa (Ag+) y Efecto Anti-Descarga`, `Q—03 · Prueba Hidrostática hasta 7 Atmósferas`, `Q—04 · Eco-Eficiencia (1 Cartucho = 150 Botellones)`.
- In [`B2BSection.tsx`](components/sections/B2BSection.tsx:22): Update eyebrow to `"04 · Proyectos B2B, HORECA y Distribuidores"`, heading to `"LLEVA AGUA PURIFICADA / A TU EMPRESA O NEGOCIO."`, and update [`PRODUCT_TYPES`](components/sections/B2BSection.tsx:22) and [`VOLUME_OPTIONS`](components/sections/B2BSection.tsx:30) to water filtration B2B tiers.
- In [`BrandStorySection.tsx`](components/sections/BrandStorySection.tsx:10): Update eyebrow to `"05 · Nuestra Misión"`, heading to `"Ingeniería de Precisión. / Pensada Para Tu Bienestar."`, and captions to water filtration engineering.
- In [`FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx:13): Update eyebrow to `"Quavite"`, heading to `"Transforma el agua de tu grifo hoy — sin herramientas ni botellones."`, and lede accordingly.

---

## PHASE 6: FOOTER, FLOATING UI, SERVER ACTIONS & SECONDARY ROUTES

### 15. Footer, Cart, WhatsApp, Server Actions & Secondary Routes
- [`components/footer/Footer.tsx`](components/footer/Footer.tsx:70): Replace all `"Samba Pets"` texts and the giant bottom watermark with `"Quavite"`.
- [`components/ui/WhatsAppFloat.tsx`](components/ui/WhatsAppFloat.tsx:45): Update `aria-label` to `"Escribir por WhatsApp a Quavite"`.
- [`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:87) & [`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx:16): Update empty cart text to `"Explora nuestros sistemas de filtración de grifo y cartuchos purificadores Quavite."`
- [`app/actions/cart.ts`](app/actions/cart.ts:22): Rename cookies to `"quavite_cart"`, `"quavite_dev_cart"`, and `"quavite_country"`.
- [`app/actions/contact.ts`](app/actions/contact.ts:59): Update webhook `source` to `"quavite-b2b"` and response message to `"Gracias. Nuestro equipo de ingeniería comercial te contactará en menos de 24 horas hábiles."`
- [`app/products/page.tsx`](app/products/page.tsx:9), [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:70), [`app/search/page.tsx`](app/search/page.tsx:9), [`app/account/page.tsx`](app/account/page.tsx:8), [`app/cart/page.tsx`](app/cart/page.tsx:6): Update all metadata, placeholders, `reviewHandle` checks, and product detail accordions (`"Tecnología de Filtración Aragon"`, `"Guía de Instalación (3 Minutos) y Mantenimiento"`, `"Especificaciones Técnicas y Garantía Quavite"`).

---

## PHASE 7: VERIFICATION & BUILD CHECK
1. Run a project-wide search (`grep` / `ripgrep`) for case-insensitive `samba`, `perro`, `mascota`, `galleta`, `hígado`, `kibble`, `petName` to verify zero leftover pet references remain.
2. Run `npx tsc --noEmit` and `npm run build` to verify zero TypeScript or Next.js build errors.
