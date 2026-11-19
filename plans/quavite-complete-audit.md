# Complete Application Audit & Rebranding Blueprint: Samba Pets → Quavite

## 1. Executive Summary & Current State Diagnosis

The current repository is a **Next.js 16.4.2 + React 19.3 + Tailwind CSS v4 + GSAP 3.15 + Shopify Storefront API** e-commerce and B2B manufacturing application currently branded as **Samba Pets** (pet food, extruded kibble, and baked liver biscuits).

However, the workspace already contains raw 3D and live-action water filtration media assets across:
- [`_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png`](_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png) through [`00240.png`](_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00240.png): 195 high-resolution 1080p PNG frames of a **Chrome Faucet Water Filter** on an obsidian studio background disassembling in 3D to expose its internal **Aragon** microporous cartridge, O-rings, stainless steel screws, and diverter valve.
- [`../FIlter web/next-3d-landing/public/imagenesfiltro2/00001.png`](../FIlter web/next-3d-landing/public/imagenesfiltro2/00001.png) through [`00192.png`](../FIlter web/next-3d-landing/public/imagenesfiltro2/00192.png) and `Water_filter_dispensing_purified…_20261008153155.mp4`: 192 frames and video of a **Matte Titanium / Gunmetal Faucet Filter** in a real modern kitchen switching between `"Original"` and `"Filtered"` water modes.

This document provides the complete file-by-file, token-by-token, and asset-by-asset audit required to transform the application into **Quavite** (*Aqua + Vita* — High-Precision Water Filtration & Purification Systems).

---

## 2. Brand Research & Color Psychology for Quavite

### 2.1 Brand Identity & Positioning
- **Brand Name**: **Quavite** (*Aqua* = Water + *Vita/Vite* = Life & Vitality)
- **Category**: Architectural Domestic & Commercial Water Filtration Systems (Faucet Purifiers, Multi-Stage Cartridges, Under-Sink Ultrafiltration)
- **Visual Archetype**: Swiss Hydro-Engineering meets Cellular Wellness (inspired by LARQ, Grohe Blue, Dyson, and Coway).
- **Why the Current Palette Fails for Water**:
  In [`app/globals.css`](app/globals.css:7), the current palette uses warm organic tones (`--color-bone: #f6f4ef`, `--color-bone-2: #efece5`, `--color-sage: #89956f`, `--color-sand: #c8b99a`). Psychologically, warm beige, olive sage, and sand evoke grain, soil, and baked pet food—the antithesis of crystalline, purified water.
  Additionally, in [`public/sequence/desktop/`](public/sequence/desktop/frame_003.webp), the current top gradient wash in [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:447) uses warm bone over a sunlit garden, whereas the new water filter sequence ([`_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png`](_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png)) has a deep studio obsidian background (`#0A0E13`) with mirror-polished chrome and a terracotta-mineral **Aragon** core.

### 2.2 Recommended Quavite Color System (`@theme` Token Mapping)

To avoid breaking utility classes across 25+ components while completely transforming the visual identity, we map the existing token names in [`app/globals.css`](app/globals.css:7) to the **Quavite Hydro-Crystalline & Obsidian Chrome Palette**:

| CSS Variable in [`app/globals.css`](app/globals.css:7) | Current Value (Samba Pets) | New Value (Quavite) | Color Name & Psychological Role |
| :--- | :--- | :--- | :--- |
| `--color-bone` | `#f6f4ef` (Warm Beige) | `#F4F8FB` | **Glacial Pure White** — Crisp, oxygenated ice-water background for light sections |
| `--color-bone-2` | `#efece5` (Oatmeal) | `#E6EFF6` | **Frosted Mineral Mist** — Secondary surface for cards, pills, and subtle containers |
| `--color-ink` | `#171816` (Warm Black) | `#0B1520` | **Abyssal Hydro Navy-Black** — High-contrast primary typography (`16.8:1` AAA contrast) |
| `--color-mute` | `#686a64` (Warm Olive Gray) | `#4E6375` | **Titanium Slate Gray** — Technical body copy, metadata, and secondary labels |
| `--color-char` | `#151714` (Forest Charcoal) | `#080D13` | **Studio Obsidian** — Matches the 3D Chrome Water Filter sequence background seamlessly |
| `--color-char-2` | `#1d201c` (Dark Moss) | `#101924` | **Anodized Gunmetal** — Elevated dark cards in B2B, video, and footer sections |
| `--color-sage` | `#89956f` (Herbal Sage) | `#0EA5E9` | **Quavite Hydro Cyan** — Primary purity indicator, active states, focus rings, pulse dots |
| `--color-sage-deep` | `#6f7a57` (Deep Olive) | `#0284C7` | **Deep Oceanic Azure** — Primary button hover, verified badges, timeline progress bar |
| `--color-sand` | `#c8b99a` (Biscuit Sand) | `#38BDF8` | **Crystalline Ice Blue** — Dark-mode eyebrows, technical telemetry readouts, text selection |
| `--color-line` | `rgb(23 24 22 / 0.12)` | `rgb(11 21 32 / 0.10)` | **Hairline Chrome Rule (Light)** — Architectural precision borders |
| `--color-line-dark` | `rgb(246 244 239 / 0.14)` | `rgb(244 248 251 / 0.14)` | **Hairline Chrome Rule (Dark)** — Subtle glassmorphic borders on dark sections |

> **Hardcoded Hex Colors to Replace in JS/TSX**:
> 1. [`app/layout.tsx`](app/layout.tsx:57): `themeColor: "#F6F4EF"` → `"#080D13"` or `"#F4F8FB"`.
> 2. [`components/sections/ManufacturingSection.tsx`](components/sections/ManufacturingSection.tsx:276): GSAP timeline badge animation uses hardcoded `#F6F4EF`, `#171816`, and `#6F7A57` → update to `#F4F8FB`, `#0B1520`, and `#0284C7`.
> 3. [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:447) & [`components/hero/Hero.tsx`](components/hero/Hero.tsx:106): Top gradient wash uses `rgb(246_244_239/...)` with dark text `text-ink`. Because the new 3D water filter sequence ([`_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png`](_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png)) is shot on a **dark obsidian studio background**, the Hero overlay and top wash should transition to a dark obsidian vignette (`from-char/90 via-char/45 to-transparent`) with crisp white/glacial typography (`text-bone`) so the chrome faucet and filter shine without a milky beige wash obscuring the top of the faucet!

---

## 3. Architecture & Data Flow Map

```mermaid
flowchart TD
  subgraph ConfigAndTheme[Core Brand and Theme Layer]
    PKG[package.json: name quavite]
    CSS[app/globals.css: Hydro-Crystalline Theme Tokens]
    SITE[lib/utils/site.ts: Quavite Metadata and Navigation]
    LAY[app/layout.tsx: SEO, OpenGraph, JSON-LD]
  end

  subgraph MediaPipeline[Media and 3D Sequence Pipeline]
    RAW[_MConverter.eu_Chrome_water_filter_disassembles_1080p]
    RAW2[FIlter web imagenesfiltro2 and mp4]
    CONV[scripts/convert-sequence.sh: Contiguous Frame Indexing]
    PREP[scripts/prepare-assets.py: Quavite Stills and Product Crops]
    PUB[public/sequence and public/images and public/video]
    RAW --> CONV --> PUB
    RAW2 --> PREP --> PUB
  end

  subgraph StorefrontData[Catalog and Social Proof Layer]
    MOCK[lib/shopify/mock.ts: Quavite Filters and Cartridges]
    REV[lib/reviews/data.ts: Verified Water Quality Reviews]
    CART[app/actions/cart.ts: quavite_cart Cookies]
    CONT[app/actions/contact.ts: quavite-b2b Webhook Source]
  end

  subgraph UIPagesAndSections[Next.js App Router and Sections]
    SEQ[components/image-sequence/ImageSequence.tsx]
    MFG[components/sections/ManufacturingSection.tsx]
    FILM[components/sections/BrandFilmSection.tsx]
    PROD[components/sections/ProductsSection.tsx]
    REVS[components/sections/ReviewsSection.tsx]
    QUAL[components/sections/QualitySection.tsx]
    B2B[components/sections/B2BSection.tsx]
    STORY[components/sections/BrandStorySection.tsx]
    CTA[components/sections/FinalCtaSection.tsx]
  end

  ConfigAndTheme --> UIPagesAndSections
  MediaPipeline --> UIPagesAndSections
  StorefrontData --> UIPagesAndSections
```

---

## 4. Complete File-by-File Audit & Required Changes

### 4.1 Project Configuration & Environment
1. **[`package.json`](package.json:2)**
   - **Current**: `"name": "samba-pets"`
   - **Change**: `"name": "quavite"`
2. **[`.env.example`](.env.example:2)**
   - **Current**: Comment header `# Samba Pets — environment variables`
   - **Change**: `# Quavite — environment variables`

### 4.2 Global Styles, Site Configuration & Root Layout
3. **[`app/globals.css`](app/globals.css:3)**
   - **Current**: Samba Pets design system comment and warm neutral `@theme` palette (lines 3–19).
   - **Change**: Update design system comment to `Quavite — Hydro-Engineering & Water Purification Design System` and replace all 11 `--color-*` tokens with the Quavite Glacial/Obsidian/Hydro-Cyan palette.
4. **[`lib/utils/site.ts`](lib/utils/site.ts:1)**
   - **Current**:
     - `whatsappDefaultText`: `"Hola Samba Pets, me gustaría recibir información sobre sus productos y manufactura."`
     - `name` / `shortName`: `"Samba Pets"`
     - `description`: `"Samba Pets fabrica alimento seco, snacks y galletas de hígado para perros..."`
     - `social`: `@sambapets`, `"Samba Pets Oficial"`, badges `"Reels y perros felices"`, `"Videos en planta y premios"`
     - `nav`: `"Productos"`, `"Reseñas"`, `"Manufactura"`, `"Calidad"`, `"Nosotros"`, `"Contacto"`
   - **Change**:
     - `whatsappDefaultText`: `"Hola Quavite, me gustaría recibir asesoría sobre sus sistemas de filtración de agua y repuestos."`
     - `name` / `shortName`: `"Quavite"`
     - `description`: `"Quavite diseña y ensambla sistemas avanzados de filtración y purificación de agua con tecnología multietapa Aragon y acabados en cromo y titanio para el hogar y la industria."`
     - `social`: `@quavite`, `"Quavite Oficial"`, badges `"Pruebas de pureza e instalación"`, `"Comunidad de bienestar e hidratación"`, `"Ingeniería hidráulica en 3D"`
     - `nav`: Update `"Manufactura"` → `"Tecnología"` (linking to `/#manufacturing`) and `"Calidad"` → `"Certificación"` (or keep `"Calidad"`).
5. **[`app/layout.tsx`](app/layout.tsx:21)**
   - **Current**:
     - `title.default`: `"Samba Pets — Alimento, Snacks y Manufactura para Mascotas"`
     - `title.template`: `"%s · Samba Pets"`
     - `openGraph.title` & `twitter.title`: `"Samba Pets — Nutrición Diseñada Con Propósito"`
     - `openGraph.images[0].alt`: `"Galletas de hígado Samba Pets junto a un golden retriever"`
     - `viewport.themeColor`: `"#F6F4EF"`
   - **Change**:
     - `title.default`: `"Quavite — Sistemas de Filtración y Purificación Avanzada de Agua"`
     - `title.template`: `"%s · Quavite"`
     - `openGraph.title` & `twitter.title`: `"Quavite — Pureza Molecular en Cada Gota"`
     - `openGraph.images[0].alt`: `"Sistema de filtración de agua Quavite en acabado cromo de alta precisión"`
     - `viewport.themeColor`: `"#F4F8FB"`

### 4.3 Media Assets & Sequence Conversion Pipeline (CRITICAL TECHNICAL AUDIT)
6. **[`scripts/convert-sequence.sh`](scripts/convert-sequence.sh:1)**
   - **Critical Bug Identified**:
     The directory [`_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/`](_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png) contains **195 PNG files** numbered `00001.png` to `00240.png` with non-contiguous gaps (e.g., `00040.png` and `00041.png` do not exist).
     Currently, [`scripts/convert-sequence.sh`](scripts/convert-sequence.sh:13) uses `num=$((10#$base))`, which produces missing frame numbers in `public/sequence/desktop/frame_XXX.webp`! Meanwhile, [`paddedFrames()`](components/image-sequence/frames.ts:9) in [`components/image-sequence/frames.ts`](components/image-sequence/frames.ts:9) requests every sequential index `frame_001.webp` through `frame_N.webp`, causing `404 Not Found` requests on missing frame numbers.
   - **Change**:
     Update [`scripts/convert-sequence.sh`](scripts/convert-sequence.sh:10) to enumerate sorted PNG files sequentially (`idx=1..195`) so `public/sequence/desktop/frame_001.webp` through `frame_195.webp` (and mobile `frame_001.webp` through `frame_098.webp`) are 100% contiguous with zero 404s.
7. **[`scripts/prepare-assets.py`](scripts/prepare-assets.py:1)**
   - **Current**: Extracts frames from `_MConverter.eu_Dog_eating_treat_commercial...` and `Zambapng.png` to generate dog/biscuit images (`liver-biscuits-1.webp`, `dry-food-1.webp`, `treat-pouch-1.webp`, `bond.webp`, `treat-moment.webp`, `facility.webp`, `sealing.webp`, `og-image.jpg`).
   - **Change**: Update script to generate all editorial stills, product images, OpenGraph image (`public/og-image.jpg`), and brand icons (`public/brand/logo.png`, `icon-512.png`, `apple-icon.png`) from the water filter 3D disassembly sequence ([`_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/`](_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519/00001.png)) and the real kitchen faucet filter sequence/video (`../FIlter web/next-3d-landing/public/imagenesfiltro2/`).
   - Also copy `Water_filter_dispensing_purified…_20261008153155.mp4` into `public/video/` to replace the pet food videos (`video2.mp4` and `brand-film-1080.mp4`).

### 4.4 Catalog Mock Data & Social Proof Data
8. **[`lib/shopify/mock.ts`](lib/shopify/mock.ts:1)**
   - **Current**:
     - `vendor: "Samba Pets"`
     - 3 Pet Products:
       1. `liver-biscuits` ("Galletas de Hígado")
       2. `dry-dog-food` ("Alimento Seco Premium")
       3. `treat-pouch` ("Snacks de Entrenamiento")
     - 3 Pet Collections: `biscuits` ("Galletas"), `dry-food` ("Alimento Seco"), `dog-treats` ("Snacks")
   - **Change**:
     - `vendor: "Quavite"`
     - 3 Flagship Water Filtration Products:
       1. `quavite-chrome-pro` — **"Filtro de Grifo Quavite Chrome Pro"** (`productType: "Sistemas de Grifo"`, variants: `["Kit Individual (Filtro + Cartucho)", "49"]`, `["Pack Familiar (Filtro + 3 Cartuchos)", "79"]`) — Mirror-chromed stainless housing with 5-stage Aragon micro-filtration and instant dual-flow diverter valve.
       2. `quavite-titanium-matte` — **"Purificador Quavite Titanium Matte"** (`productType: "Sistemas de Grifo"`, variants: `["Edición Titanio", "59"]`, `["Pack Titanio + 2 Recambios", "85"]`) — Anodized satin titanium finish with dual mode selector (`Original` / `Filtered`) and high-flow laminar aerator.
       3. `cartucho-aragon-multietapa` — **"Cartucho Purificador Aragon 5 Etapas"** (`productType: "Cartuchos y Recambios"`, variants: `["Unidad de Recambio", "19"]`, `["Pack Anual (3 Unidades)", "48"]`) — Microporous ion-exchange polymer + activated coconut carbon block that removes 99.9% of chlorine, heavy metals, microplastics, and sediment while preserving essential minerals.
     - 3 Water Filtration Collections:
       1. `faucet-systems` ("Sistemas de Grifo")
       2. `replacement-cartridges` ("Cartuchos y Recambios")
       3. `family-packs` ("Kits de Purificación")
9. **[`lib/reviews/data.ts`](lib/reviews/data.ts:1)**
   - **Current**:
     - `ReviewProductHandle`: `"liver-biscuits" | "dry-dog-food" | "treat-pouch"`
     - `VerifiedReview` fields: `petName`, `petBreed`, `petAge` (dog name, breed, age!)
     - `BENEFIT_PRESET_TAGS`: `"Le encantó desde el primer día"`, `"Mejoró su digestión y pelaje"`, `"Ideal para entrenamiento diario"`, etc.
     - `INITIAL_VERIFIED_REVIEWS`: 6 reviews about dogs (`Max`, `Bruno`, `Milo`, `Luna`, `Thor & Kira`, `Toby`), veterinarians, kibble, and #SP-XXXX order codes.
     - `PRODUCT_RATING_SUMMARIES`: keyed by pet product handles.
   - **Change**:
     - Update `ReviewProductHandle` to `"quavite-chrome-pro" | "quavite-titanium-matte" | "cartucho-aragon-multietapa"`.
     - Replace dog profile fields (`petName`, `petBreed`, `petAge`) or repurpose into household/installation context: `householdType` (e.g., `"Familia de 4"`, `"Apartamento · Cocina Moderna"`, `"Cafetería Especializada"`), `waterUsage` (e.g., `"Agua de beber y café"`, `"Cocina y teteros"`), `installTime` (e.g., `"Instalado en 3 min"`).
     - Update `BENEFIT_PRESET_TAGS`:
       - `"Eliminó el sabor a cloro desde el día 1"`
       - `"Instalación en menos de 3 minutos sin herramientas"`
       - `"Acabado cromado de lujo que eleva la cocina"`
       - `"Flujo constante y presión impecable"`
       - `"Ahorro total frente a botellones plásticos"`
       - `"Agua cristalina para café, té y cocina"`
     - Rewrite all 6 `INITIAL_VERIFIED_REVIEWS` with authentic Colombian cities, order codes `#QV-4829`, and verified buyers (including a chemical/water engineer, specialty coffee barista, pediatric mom, and home chef).
     - Update `PRODUCT_RATING_SUMMARIES` with Quavite product handles and sales metrics.

### 4.5 Navigation, Hero & Scroll Image Sequence
10. **[`components/navigation/Header.tsx`](components/navigation/Header.tsx:1)**
    - **Current**:
      - `aria-label="Samba Pets — inicio"` and brand label `"Samba Pets"` (lines 64–69)
      - Mobile menu banner: `"Samba Pets · Manufactura y Tienda — Alimento seco, snacks y galletas de hígado..."` (lines 187–190)
      - Header background over Hero: assumes light top wash (`text-ink`).
    - **Change**:
      - Update brand name to `"Quavite"` and `aria-label="Quavite — inicio"`.
      - Update mobile menu banner to `"Quavite · Ingeniería del Agua — Sistemas de filtración multietapa, purificadores de grifo y cartuchos certificados."`
      - Ensure header contrast works cleanly over both dark Hero (when `overHero && !scrolled`) or light scrolled bar.
11. **[`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:1)**
    - **Current**:
      - `STORY_BEATS` (lines 28–61): 4 beats about pet food manufacturing (`01 PRECISIÓN`, `02 ELABORACIÓN — Formulado para premiar`, `03 CALIDAD`, `04 EMPAQUE LISTO — Sellado para máxima frescura`).
      - `DESKTOP_SOURCE = paddedFrames("/sequence/desktop", 216)` and `MOBILE_SOURCE = paddedFrames("/sequence/mobile", 108)` (lines 76–77).
      - `frameReadoutRef`: `"001 / 216"` (lines 209–213, 535).
      - `canvas` `aria-label`: `"Secuencia animada de un golden retriever disfrutando galletas de hígado Samba Pets"` (line 438).
      - Top wash: beige gradient `rgb(246_244_239/0.93)` with dark `text-ink` hero text (lines 447, 468).
      - Hero copy: `"Samba Pets · Fábrica de alimento y snacks para mascotas"`, `"Nutrición Diseñada Con Propósito"`, `"Manufactura de precisión, empaque higiénico y recetas verificadas para los perros que más queremos."` (lines 465–482).
      - Progress bar label: `"Secuencia · Samba Pets"` (line 527).
    - **Change**:
      - Update frame counts to match the contiguous converted Chrome Water Filter sequence (`195` desktop frames / `98` mobile frames, or `240` if interpolated).
      - Replace the beige top wash with a dark obsidian gradient (`from-char/90 via-char/50 to-transparent`) and light `text-bone` hero typography so the 3D Chrome Water Filter on its black studio background looks like an Apple/Dyson product reveal.
      - Update Hero copy:
        - Eyebrow: `"Quavite · Ingeniería de Purificación Hidráulica"`
        - Headline (`h1`): `"Pureza Molecular / En Cada Gota."`
        - Lede: `"Filtración multietapa con núcleo Aragon, cuerpo en cromo quirúrgico y retención del 99.9% de cloro, metales pesados y microplásticos directamente en tu grifo."`
        - Primary CTA: `"Explorar Purificadores"` (`/products`)
        - Secondary CTA: `"Ver Ingeniería 3D"` (`/#manufacturing`)
      - Update the 4 `STORY_BEATS` to match the exact 3D disassembly animation of the water filter:
        - `01 · ACERO Y CROMO` (`[0.16, 0.35]`): *"Cuerpo blindado de grado quirúrgico."* — Recubrimiento cromado anticorrosivo y válvula selectora de flujo dual de alta precisión.
        - `02 · NÚCLEO ARAGON` (`[0.38, 0.57]`): *"Filtración selectiva en 5 etapas."* — El polímero microporoso Aragon atrapa cloro, plomo, pesticidas y microplásticos sin eliminar el calcio ni el magnesio natural.
        - `03 · SELLADO HIDRÁULICO` (`[0.60, 0.78]`): *"Anillos O-Ring y acople hermético."* — Juntas de elastómero grado alimenticio y tornillería en acero inoxidable a prueba de fugas bajo alta presión.
        - `04 · AGUA VIVA AL INSTANTE` (`[0.81, 0.99]`): *"2 litros por minuto de pureza certificada."* — Pasa de agua corriente a agua purificada al instante con un solo giro de la palanca ergonómica.
      - Update progress label to `"Despiece 3D · Quavite Chrome Pro"`.
12. **[`components/hero/Hero.tsx`](components/hero/Hero.tsx:1)** (Static/Fallback Hero component)
    - **Current**: Golden retriever `alt` text, Samba Pets copy, beige gradient wash.
    - **Change**: Align copy, `alt` text, and dark obsidian gradient with `ImageSequence.tsx`.

### 4.6 Homepage Sections (02 through 09)
13. **[`components/sections/ManufacturingSection.tsx`](components/sections/ManufacturingSection.tsx:1)**
    - **Current**:
      - `PROCESS_STEPS` (lines 16–59): 6 steps of pet food production (`Preparación`, `Producción`, `Extrusión`, `Calidad`, `Empaque`, `Distribución`).
      - `VIDEO_HIGHLIGHTS` (lines 61–66): `"Línea de Extrusión"`, `"Manejo Higiénico"`, `"Empaque de Barrera"`, `"Lote Verificado"`.
      - Video badge: `"SAMBA PETS · PLANTA 01"` (line 398), `"Extrusión y Empaque en Planta"` (line 407).
      - Hardcoded GSAP badge colors `#F6F4EF`, `#171816`, `#6F7A57` (lines 276–279).
      - Image `alt`: `"Operario de Samba Pets inspeccionando sacos de alimento..."` (line 481).
    - **Change**:
      - Re-theme section to **`01 · Arquitectura de Filtración Multietapa`**:
        - Heading: `"De la Red Pública / A la Pureza Cristalina."`
        - Lede: `"Cada gota atraviesa un laberinto físico y químico de 5 etapas dentro del cartucho Quavite Aragon — eliminando contaminantes invisibles mientras conserva los minerales esenciales para tu salud."`
      - Update `PROCESS_STEPS` to the **6 Stages of Quavite Purification & Engineering**:
        1. `01 · Pre-Filtración Mecánica` — *Retención de sedimentos y partículas (> 5 micras)*: Malla de entrada en acero inoxidable que bloquea arena, óxido de tuberías y partículas en suspensión.
        2. `02 · Polímero Microporoso Aragon` — *Microfiltración laberíntica y efecto cuasi-ablandador*: Estructura globular que retiene bacterias, quistes y transforma las sales de dureza en aragonita saludable.
        3. `03 · Intercambio Iónico Selectivo` — *Captura molecular de metales pesados*: Resinas activas que neutralizan plomo, mercurio, cadmio, hierro y aluminio disueltos en el agua.
        4. `04 · Carbón Activado de Coco con Plata` — *Adsorción de cloro, pesticidas y compuestos orgánicos*: Elimina el 99.9% del olor y sabor a cloro, trihalometanos y evita la proliferación bacteriana con iones de plata.
        5. `05 · Mineralización Equilibrada` — *Conservación de electrolitos naturales*: A diferencia de la ósmosis tradicional que desmineraliza el agua, Quavite preserva el pH neutro y el aporte natural de calcio y magnesio.
        6. `06 · Flujo Laminar Purificado` — *Dispensación instantánea de alto caudal*: Salida independiente de agua filtrada lista para beber, preparar café de especialidad o cocinar sin esperas.
      - Update `VIDEO_HIGHLIGHTS` to:
        - `01 · 5 Etapas Activas` ("Polímero Aragon + carbón activado de coco")
        - `02 · 99.9% Sin Cloro` ("Eliminación certificada de metales y microplásticos")
        - `03 · 3.000 Litros` ("Capacidad de purificación por cada cartucho")
        - `04 · Instalación 3 Min` ("Adaptadores universales incluidos sin plomería")
      - Update GSAP badge hex colors to `#F4F8FB`, `#0B1520`, and `#0284C7`.
14. **[`components/sections/BrandFilmSection.tsx`](components/sections/BrandFilmSection.tsx:1)**
    - **Current**:
      - Eyebrow `"POR QUÉ LO HACEMOS"`, Heading `"HECHO PARA LOS MOMENTOS QUE ELLOS MÁS DISFRUTAN"`, Lede about dog nutrition and training treats, footer label `"Samba Pets · Producción y Empaque"`.
    - **Change**:
      - Eyebrow: `"EXPERIENCIA EN TU COCINA"`
      - Heading: `"DISEÑADO PARA ELEVAR / CADA GOTA EN TU HOGAR."`
      - Lede: `"Acabados arquitectónicos en cromo espejo y titanio mate que se integran a tu grifería como una pieza de diseño, entregando agua pura al instante sin jarras lentas ni garrafones plásticos."`
      - Footer label: `"Quavite · Ingeniería Hidráulica Doméstica"`
15. **[`components/sections/ProductsSection.tsx`](components/sections/ProductsSection.tsx:1)**
    - **Current**:
      - Heading: `"Creados Para Su Nutrición / Diaria y Entrenamiento."`
    - **Change**:
      - Eyebrow: `"02 · Sistemas y Cartuchos"`
      - Heading: `"Sistemas de Purificación / Y Recambios Certificados."`
16. **[`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:1)**
    - **Current**:
      - `STORAGE_KEY = "samba_pets_verified_reviews_v1"` and `HELPFUL_STORAGE_KEY = "samba_pets_helpful_votes_v1"` (lines 24–25).
      - `RATING_LABELS`: `"5/5 · ¡Excelente! A mi perro le encantó"` (line 28).
      - Form validation & inputs: asks for `"Nombre de tu Perro *"`, `"Raza de tu Perro"`, `"Edad de tu Perro"` (lines 151–153, 508–545).
      - Order code prefix `#SP-` and coupon `"SAMBALOVER10"` (lines 168, 210).
      - Metrics: `"99.2% Platos limpios desde el día 1"`, `"+14,200 Bolsas entregadas en Colombia"` (lines 345, 351).
      - Filter tabs: `"Galletas de Hígado"`, `"Alimento Seco Premium"`, `"Snacks de Entrenamiento"` (lines 713–715).
      - Card pet badge: `🐾 {review.petName} · {review.petBreed}` (line 798).
    - **Change**:
      - Update storage keys to `"quavite_verified_reviews_v1"` and `"quavite_helpful_votes_v1"`.
      - Update `RATING_LABELS[5]` to `"5/5 · ¡Excelente! Agua pura y sin sabor a cloro"`.
      - Replace dog form fields with:
        - `"Tipo de Hogar o Espacio *"` (e.g., `"Apartamento familiar, Estudio, Cafetería..."`)
        - `"Uso Principal del Agua"` (e.g., `"Agua de beber, café de especialidad, cocina..."`)
        - `"Tiempo de Instalación"` (e.g., `"3 minutos, sin herramientas"`)
      - Update order prefix to `#QV-` and reward coupon to `"QUAVITE10"`.
      - Update conversion metrics to:
        - `"99.9%"` — `"Reducción de cloro y sabor residual"`
        - `"+18,500"` — `"Hogares purificando su agua en Colombia"`
      - Update filter tabs to Quavite product handles (`"Quavite Chrome Pro"`, `"Quavite Titanium Matte"`, `"Cartucho Aragon 5 Etapas"`).
      - Update card badge icon from `🐾` to `💧` (`💧 {review.householdType} · {review.waterUsage} ({review.installTime})`).
17. **[`components/sections/QualitySection.tsx`](components/sections/QualitySection.tsx:1)**
    - **Current**:
      - `QUALITY_PILLARS` (lines 8–33): `Q—01 Manipulación Higiénica en Planta`, `Q—02 Superficies en Acero Inoxidable`, `Q—03 Empaque de Barrera Resellable`, `Q—04 Consistencia Lote a Lote`.
      - Heading: `"Cuidado Que Se Ve / En Cada Empaque."`
      - Figures: `"Sellado Hermético · Verificación manual con guantes"` and `"Ventana de Inspección · Uniformidad visible"`.
    - **Change**:
      - Eyebrow: `"03 · Estándares y Certificación"`
      - Heading: `"Pureza Que Se Siente / En Cada Vaso."`
      - Lede: `"La ingeniería de Quavite combina materiales de grado médico y alimenticio con pruebas hidrostáticas rigurosas para garantizar cero fugas y máxima retención de contaminantes."`
      - Update `QUALITY_PILLARS`:
        - `Q—01 · Carcasa Libre de BPA y Cromo Quirúrgico`: Aleaciones y polímeros de grado alimenticio certificados que no liberan microplásticos ni alteran la composición del agua.
        - `Q—02 · Tecnología Anti-Retorno y Efecto Bacteriostático`: Iones de plata integrados en la matriz del cartucho Aragon que impiden el crecimiento de bacterias dentro del filtro.
        - `Q—03 · Prueba Hidrostática de Alta Presión`: Cada válvula selectora y sello O-ring es probado hasta 7 atmósferas para asegurar un acople hermético y libre de goteos.
        - `Q—04 · Eco-Eficiencia (1 Cartucho = 6.000 Botellas)`: Un solo cartucho Quavite purifica hasta 3.000 litros, eliminando el gasto y la huella plástica de cientos de botellones.
18. **[`components/sections/B2BSection.tsx`](components/sections/B2BSection.tsx:1)**
    - **Current**:
      - `PRODUCT_TYPES` (lines 22–28): `"Alimento Seco para Perros"`, `"Galletas Horneadas"`, `"Snacks y Premios"`, etc.
      - `VOLUME_OPTIONS` (lines 30–36): `"500 – 2.500 Bolsas / Mes"`, etc.
      - Copy references pet food extrusion, baking, and Samba Pets commercial team.
    - **Change**:
      - Eyebrow: `"04 · Proyectos B2B, HORECA y Distribuidores"`
      - Heading: `"LLEVA AGUA PURIFICADA / A TU EMPRESA O NEGOCIO."`
      - Lede: `"Equipamos oficinas, restaurantes, cafés de especialidad, proyectos inmobiliarios y distribuidores mayoristas con sistemas de filtración Quavite y suministro programado de cartuchos."`
      - Update `PRODUCT_TYPES`:
        - `"Sistemas de Grifo Quavite Chrome / Titanium (Mayorista)"`
        - `"Suministro Corporativo de Cartuchos Aragon"`
        - `"Soluciones para Restaurantes, Cafés y Hoteles (HORECA)"`
        - `"Dotación para Proyectos Inmobiliarios y Constructoras"`
        - `"Distribución Autorizada / Alianza Comercial"`
      - Update `VOLUME_OPTIONS`:
        - `"Lote Piloto / Dotación de Oficina (10 – 25 unidades)"`
        - `"25 – 100 Sistemas o Cartuchos / Mes"`
        - `"100 – 500 Unidades / Mes"`
        - `"500+ Unidades / Proyecto Institucional"`
        - `"Requerimiento Corporativo a Medida"`
19. **[`components/sections/BrandStorySection.tsx`](components/sections/BrandStorySection.tsx:1)**
    - **Current**:
      - Heading: `"Hecho Con Disciplina. / Pensado Para Su Alegría."`
      - Lede & gallery captions reference golden retrievers, star-shaped liver biscuits, and Samba Pets.
    - **Change**:
      - Eyebrow: `"05 · Nuestra Misión"`
      - Heading: `"Ingeniería de Precisión. / Pensada Para Tu Bienestar."`
      - Lede: `"Quavite nació para transformar el agua del grifo en una fuente inagotable de salud — combinando diseño industrial minimalista con tecnología de purificación molecular sin desperdicio plástico."`
      - Update gallery captions:
        - Figure 1: `"Hidratación Consciente"` · `"Agua pura al instante para toda la familia"`
        - Figure 2: `"Núcleo Aragon"` · `"Microfiltración selectiva en 5 etapas"`
        - Commitment card: `"Porque diseñamos cada componente — desde la válvula selectora cromada hasta el cartucho microporoso Aragon — cada sistema Quavite respalda años de pureza confiable en tu hogar."`
20. **[`components/sections/FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx:1)**
    - **Current**:
      - Eyebrow `"Samba Pets"`, Heading `"Listos para su próximo plato — o para tu próxima línea de productos."`, Lede about dry food and liver biscuits.
    - **Change**:
      - Eyebrow: `"Quavite"`
      - Heading: `"Transforma el agua de tu grifo hoy — sin herramientas ni botellones."`
      - Lede: `"Explora nuestros sistemas Quavite Chrome Pro, Titanium Matte y cartuchos de recambio Aragon, o solicita una cotización corporativa B2B."`

### 4.7 Footer, Floating UI, Cart & Secondary Pages
21. **[`components/footer/Footer.tsx`](components/footer/Footer.tsx:1)**
    - **Current**:
      - Brand title `"Samba Pets"`, description about dry dog food and liver biscuits, giant watermark `"Samba Pets"` (line 145), copyright `"© Samba Pets. Todos los derechos reservados."` (line 149).
    - **Change**:
      - Replace all `"Samba Pets"` occurrences with `"Quavite"`, update footer description to water filtration systems and cartridges, and update giant typographic watermark to `"Quavite"`.
22. **[`components/ui/WhatsAppFloat.tsx`](components/ui/WhatsAppFloat.tsx:45)**
    - **Current**: `aria-label="Escribir por WhatsApp a Samba Pets"`
    - **Change**: `aria-label="Escribir por WhatsApp a Quavite"`
23. **[`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:87)** & **[`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx:16)**
    - **Current**: Empty cart message says `"Explora nuestro alimento seco, snacks y galletas de hígado..."`
    - **Change**: `"Explora nuestros sistemas de filtración de grifo y cartuchos purificadores Quavite."`
24. **[`app/actions/cart.ts`](app/actions/cart.ts:22)**
    - **Current**: `CART_COOKIE = "samba_cart"`, `DEV_CART_COOKIE = "samba_dev_cart"`, country cookie `"samba_country"`.
    - **Change**: Rename to `"quavite_cart"`, `"quavite_dev_cart"`, and `"quavite_country"`.
25. **[`app/actions/contact.ts`](app/actions/contact.ts:59)**
    - **Current**: `source: "samba-pets-b2b"` and response message `"nuestro equipo de manufactura..."`
    - **Change**: `source: "quavite-b2b"` and `"nuestro equipo de ingeniería comercial..."`
26. **[`app/products/page.tsx`](app/products/page.tsx:9)**
    - **Current**: Metadata and header copy reference `"Alimento Seco, Snacks y Galletas de Hígado"` and `"Catálogo Samba Pets"`.
    - **Change**: Update to `"Purificadores de Agua, Sistemas de Grifo y Cartuchos Aragon"` and `"Catálogo Quavite"`.
27. **[`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:70)**
    - **Current**:
      - `reviewHandle` check hardcodes `"liver-biscuits" | "dry-dog-food" | "treat-pouch"`.
      - Accordions: `"Ingredientes"`, `"Guía de Alimentación"`, `"Manufactura y Empaque"` (Samba Pets barrier bags), `"Más de Samba Pets"`.
    - **Change**:
      - Update `reviewHandle` check to `"quavite-chrome-pro" | "quavite-titanium-matte" | "cartucho-aragon-multietapa"`.
      - Rename accordion labels to `"Tecnología de Filtración"`, `"Guía de Instalación y Mantenimiento"`, and `"Especificaciones y Garantía Quavite"`.
      - Update related section eyebrow to `"Más de Quavite"`.
28. **[`app/search/page.tsx`](app/search/page.tsx:9)**
    - **Current**: Metadata and search input placeholder say `"Busca alimento seco, galletas de hígado, snacks…"`.
    - **Change**: `"Busca filtros de grifo, Quavite Chrome, cartuchos Aragon…"`.
29. **[`app/account/page.tsx`](app/account/page.tsx:8)** & **[`app/cart/page.tsx`](app/cart/page.tsx:6)**
    - **Current**: Metadata descriptions reference `"Samba Pets"`.
    - **Change**: Update to `"Quavite"`.
