odo el# Plan Maestro de Transformación E-Commerce, Identidad de Marca y Operación E2E · SAMBA PET

> **Objetivo Ejecutivo:** Transformar la plantilla empresarial actual (basada en **VIDECOL / Quavite**) en una tienda e-commerce B2C + B2B 100 % independiente para **SAMBA PET**, empresa industrial fabricante y comercializadora de productos para perros. Cualquier comprador o aliado comercial debe reconocer a **Samba Pet** desde la portada, el buscador y la miniatura de WhatsApp hasta la pasarela de pago, el correo de confirmación, la guía logística impresa en blanco y negro (`10×15 cm`), el portal de rastreo y la atención posventa, mientras el equipo interno gestiona catálogo, inventario unificado (unidad/caja), ventas, cotizaciones mayoristas y devoluciones desde su propio panel `/admin`.

---

## 0. Estrategia de Aislamiento de Rama y Entorno

1. **Rama independiente de trabajo:**
   - Partir del commit base actual de la plantilla (`HEAD` de la rama de referencia de VIDECOL) y crear una rama dedicada: `feat/samba-pet-storefront-and-admin`.
   - Mantener la producción de VIDECOL estrictamente como referencia de solo lectura.
2. **Aislamiento de Base de Datos y Persistencia ([`lib/commerce/db.ts`](lib/commerce/db.ts:27)):**
   - Configurar un directorio transaccional y/o esquema PostgreSQL separado (`QUAVITE_DATA_DIR` / `DATABASE_URL` específico para `samba_pet_commerce`) y reemplazar el snapshot semilla ([`lib/commerce/production-snapshot.json`](lib/commerce/production-snapshot.json:1) y [`lib/commerce/seed.ts`](lib/commerce/seed.ts:524)) para que **ninguna operación de Samba Pet toque la base de datos de producción de VIDECOL (`Filtros-Agua`)**.

---

## 1. Auditoría Previa de la Plantilla (Inventario Completo: Reutilizar, Adaptar o Retirar)

Tras auditar el código fuente, el estado semilla, el motor transaccional y los activos en [`public/`](public), se identificó que el repositorio **ya contiene activos fotográficos y el logo oficial de Samba Pet** en [`public/brand/logo.png`](public/brand/logo.png), [`public/logo.png`](public/logo.png), [`public/og-image.jpg`](public/og-image.jpg), [`public/images/`](public/images) y [`public/sequence/`](public/sequence), mientras que la capa de interfaz, textos, catálogo semilla, correos y rótulos conserva la implementación de **VIDECOL / Quavite** (filtros Geyser Euro, cartuchos Aragon y desechables compostables).

### 1.1 Rutas de Tienda Pública y API (`app/`)

| Ruta / Archivo | Estado Actual en Plantilla | Decisión | Acción Técnica Detallada para SAMBA PET |
| :--- | :--- | :--- | :--- |
| [`app/layout.tsx`](app/layout.tsx:1) | Metadatos, JSON-LD `Organization`, OpenGraph y favicon apuntan a `VIDECOL — Filtros de Agua y Productos Ecológicos` y `/brand/logo-videcol.png` (ruta inexistente). `themeColor: "#080D13"`. | **Adaptar** | Configurar título base `SAMBA PET — Nutrición, Snacks y Productos Industriales para Perros`, favicon `/brand/logo.png`, Apple icon `/brand/apple-icon.png`, `og:image` `/og-image.jpg` (`1200×630` para WhatsApp), `themeColor: "#192B46"` y JSON-LD `Organization` de Samba Pet. |
| [`app/globals.css`](app/globals.css:1) | Sistema de diseño verde esmeralda VIDECOL (`#047857`, `#065f46`, `#ecfdf5`, `--color-bone: #f6faf8`). | **Adaptar** | Centralizar tokens `@theme` de Samba Pet: Azul Tinta `#192B46` (navegación y títulos), Naranja Quemado `#B94417` con texto `#FFFFFF` (botón principal `.btn-primary`), Marfil `#FFF8F0` y Blanco `#FFFFFF` (fondos y fichas), Grafito `#273447` (texto), Espresso Marca `#4B2417` y Ocre Dorado `#D69A4A` (extraídos del logo oficial). |
| [`app/page.tsx`](app/page.tsx:1) | Flujo de 7 secciones centrado en filtros de agua 3D, estudios de cloro y calculadora de botellones. | **Adaptar** | Reordenar narrativa para el comprador de perros: 1) Hero + Secuencia Golden Retriever & Planta Samba Pet, 2) Catálogo con CTA principal `Ver productos para perros`, 3) Proceso Industrial e Inocuidad, 4) Guía Interactiva de Tallas y Porciones Diarias, 5) Canal Mayorista `Cotizar por volumen`, 6) Reseñas verificadas, 7) CTA Final. |
| [`app/products/page.tsx`](app/products/page.tsx:1) | Catálogo con filtros `WATER_FILTERS` y `ECOLOGICAL_PRODUCTS`, aislamiento de bolsas de maíz y reseñas simuladas. | **Adaptar** | Mostrar exclusivamente categorías confirmadas de productos para perros, conservando filtros útiles de compra (categoría, etapa/tamaño del perro, presentación unidad/caja, rango de precio COP y disponibilidad en stock). |
| [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:1) | Ficha con JSON-LD `Product`, migas de pan por línea de agua/ecológicos y cross-sell forzado al cartucho Aragon (`cartucho-aragon-multietapa`). | **Adaptar** | Adaptar JSON-LD `Product` (marca `Samba Pet`, SKU real, disponibilidad y `AggregateRating` solo si existen reseñas reales verificadas > 0). Eliminar cross-sell hardcoded de cartuchos Aragon y vincular cross-sell a productos complementarios para perros. |
| [`app/collections/[handle]/page.tsx`](app/collections/[handle]/page.tsx:1) | Colecciones hardcoded para `faucet-systems`, `replacement-cartridges`, `ecological-products`, `compostable-bags`. | **Adaptar** | Reemplazar por colecciones reales del catálogo canino (`snacks-horneados`, `alimento-seco`, `accesorios-y-empaques`, `cajas-mayoristas`). |
| [`app/search/page.tsx`](app/search/page.tsx:1) | Buscador con placeholder `"Busca filtros de agua, cartuchos Aragon, bolsas compostables..."` y píldoras de agua/desechables. | **Adaptar** | Actualizar placeholder a `"Busca galletas de hígado, alimento seco, bolsas dispensadoras, tallas o SKU..."` y píldoras rápidas por categorías de perros. |
| [`app/cart/page.tsx`](app/cart/page.tsx:1) | Página de carrito con metadatos de VIDECOL. | **Adaptar** | Actualizar metadatos a Samba Pet y asegurar resumen claro de presentación (unidad vs. caja), subtotal y flete estimado antes de ir al checkout. |
| [`app/checkout/page.tsx`](app/checkout/page.tsx:1) | Checkout con recordatorio de reposición de cartucho Aragon (`90/180/365 días`), cupón `VIDECOL5` y claves `videcol_checkout_draft_v2`. | **Adaptar** | Mostrar claramente antes de pagar: **presentación elegida (unidad o caja con unidades incluidas), subtotal, flete (`$0 COP` pagando en línea o tarifa transportadora en contraentrega) y total (`Pagas hoy` vs. `Pagas al recibir`)**. Reemplazar recordatorio de cartucho por recordatorio opcional de reabastecimiento de alimento/snacks para perro (`15 / 30 / 60 días`). |
| [`app/checkout/pasarela/page.tsx`](app/checkout/pasarela/page.tsx:1) | Pasarela Sandbox Wompi / Mercado Pago con titular por defecto `"TITULAR QUAVITE"`. | **Adaptar** | Mostrar a **SAMBA PET S.A.S.** como comercio beneficiario verificado, aplicar paleta de marca en cabecera y usar `"TITULAR SAMBA PET"` en pruebas Sandbox. |
| [`app/distribuidores/page.tsx`](app/distribuidores/page.tsx:1) | Página B2B con fondo verde `#062E22` orientada a bolsas compostables y filtros Geyser. | **Adaptar** | Transformar en el portal **Cotizar por volumen (Canal Mayorista y Distribuidores Samba Pet)** para veterinarias, pet shops, criaderos y distribuidores regionales. |
| [`app/rastrear/page.tsx`](app/rastrear/page.tsx:1) | Centro de rastreo logístico con textos de `VIDECOL Colombia (Filtros de agua y Productos ecológicos)`. | **Adaptar** | Rebrandear a **Centro de Rastreo Logístico · Samba Pet Colombia**, manteniendo verificación por token HMAC o correo/teléfono y línea de tiempo de 9 estados. |
| [`app/resenas/page.tsx`](app/resenas/page.tsx:1) | Portal de reseñas con 357 reseñas sintéticas de filtros y bolsas. | **Adaptar** | Rebrandear a **Opiniones Verificadas de Compradores · Samba Pet**, iniciando cada SKU nuevo con **0 reseñas** y habilitando publicación solo para compras reales verificadas por número de orden. |
| [`app/account/page.tsx`](app/account/page.tsx:1) | Portal de cuenta con botón `"Ver filtro Geyser Euro"`. | **Adaptar** | Rebrandear a Samba Pet y cambiar acción secundaria a `"Ver productos para perros"` (`/products`). |
| [`app/policies/[handle]/page.tsx`](app/policies/[handle]/page.tsx:1) | Políticas legales de `VIDECOL PRODUCTOS ECOLÓGICOS SAS (NIT 901.674.642)`, bono `VIDECOL5` e higiene de cartuchos hidráulicos. | **Adaptar** | Actualizar las 4 políticas (`privacy`, `terms`, `shipping`, `returns`) a la razón social de **Samba Pet**, condiciones de conservación e inocuidad de alimentos/artículos para perros, garantías documentadas y retracto/devolución. |
| **`app/not-found.tsx` (Faltante)** | **No existe en el proyecto** (cae al 404 genérico de Next.js sin marca). | **Crear** | Crear página `404` personalizada con logo oficial de Samba Pet, mensaje claro (`"Esta página se fue a pasear"`), buscador rápido y botón principal `"Ver productos para perros"`. |
| [`app/robots.ts`](app/robots.ts:1) y [`app/sitemap.ts`](app/sitemap.ts:1) | `robots.ts` bloquea `/api/`, `/cart`, `/account` (falta `/admin`). `sitemap.ts` omite `/distribuidores` y `/rastrear`. | **Adaptar** | Bloquear `/admin` en `robots.ts` y agregar `/distribuidores` y `/rastrear` junto con los nuevos handles de productos y categorías caninas en `sitemap.ts`. |
| [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:1) | Genera rótulo `10×15 cm` con encabezado `QUAVITE COLOMBIA · Ingeniería de Purificación` y remitente `Quavite Filtration S.A.S. · NIT 901.884.210-4`. | **Adaptar** | Rebrandear a **SAMBA PET COLOMBIA**, incluir logo de Samba Pet con filtro de alto contraste monocromático (`grayscale(100%) contrast(140%)`) para impresión térmica en blanco y negro, remitente oficial de bodega Samba Pet y detalle de presentación (`Unidad` vs `Caja x N uds`). |
| [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:1), [`app/api/v1/cart/recover/route.ts`](app/api/v1/cart/recover/route.ts:1), [`app/api/v1/cart/unsubscribe/route.ts`](app/api/v1/cart/unsubscribe/route.ts:1), [`app/api/v1/events/route.ts`](app/api/v1/events/route.ts:1), [`app/api/v1/health/db/route.ts`](app/api/v1/health/db/route.ts:1) | Endpoints transaccionales con firma HMAC, idempotencia de webhooks y recuperación de carrito. | **Reutilizar / Adaptar** | Conservar intacta la arquitectura de seguridad e idempotencia; actualizar textos de respuesta HTML en `/api/v1/cart/unsubscribe` para que figure **Samba Pet** como responsable del tratamiento. |

### 1.2 Componentes de Interfaz (`components/`)

| Componente | Estado Actual | Decisión | Acción Técnica Detallada para SAMBA PET |
| :--- | :--- | :--- | :--- |
| [`components/navigation/Header.tsx`](components/navigation/Header.tsx:1) | Muestra `VIDECOL · Productos Ecológicos`, botones `Comprar filtro` y `Comprar cartucho de repuesto`, y CTA `Ver filtro Geyser Euro`. | **Adaptar** | Mostrar logo oficial `/brand/logo.png` respetando proporciones y área de seguridad, navegación por categorías de perros, enlace directo a `Cotizar por volumen` (`/distribuidores`), `Rastrear mi pedido` (`/rastrear`) y botón principal `Ver productos para perros` (`/products`). |
| [`components/footer/Footer.tsx`](components/footer/Footer.tsx:1) | Muestra `VIDECOL PRODUCTOS ECOLÓGICOS SAS`, enlaces a Geyser Euro y marca de agua gigante `VIDECOL`. | **Adaptar** | Actualizar a **SAMBA PET**, categorías para perros, botón `Cotizar por volumen`, datos legales/contacto oficiales y marca de agua tipográfica `SAMBA PET`. |
| [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:1) y [`components/image-sequence/frames.ts`](components/image-sequence/frames.ts:1) | Lee `/sequence/desktop` (configurado a 240 frames aunque solo hay 10 frames sueltos) y `/sequence/mobile` (`108` frames reales del Golden Retriever y empaque Samba Pet). Textos `STORY_BEATS` hablan de botellones, cloro pág. 35 y tinto en la llave. | **Adaptar** | Sincronizar el motor de secuencia con los **108 fotogramas reales** de Samba Pet (`public/sequence/mobile/frame_001.webp` a `frame_108.webp`), cambiar el color base del canvas de `#071913` a `#192B46`, actualizar los 4 `STORY_BEATS` a la historia de Samba Pet y fijar `Ver productos para perros` como CTA principal del Hero. |
| [`components/hero/Hero.tsx`](components/hero/Hero.tsx:1) | Usa `/images/hero.webp` (foto real de Golden Retriever junto al empaque Samba Pet), pero con texto `"Agua Pura al Instante Directo de tu Grifo"`. | **Adaptar** | Actualizar textos y CTAs (`Ver productos para perros` y `Cotizar por volumen`) para uso como fallback estático o Hero de carga instantánea en conexiones lentas (`Save-Data` / `prefers-reduced-motion`). |
| [`components/sections/ProductsSection.tsx`](components/sections/ProductsSection.tsx:1) | Tabs `Filtros de agua` y `Desechables ecológicos` + activador del cupón `VIDECOL5`. | **Adaptar** | Reemplazar tabs por las categorías confirmadas del catálogo de perros de Samba Pet y CTA `Ver productos para perros`. Retirar lógica hardcoded de `VIDECOL5`. |
| [`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:1) | Tarjeta de altura uniforme con lógica hardcoded de `VIDECOL5` para `var-fil-001-ind` y textos de Geyser Aragon / compostabilidad. | **Adaptar** | Conservar la arquitectura de altura uniforme y swipe táctil; mostrar categoría canina, SKU, badge de unidades por presentación (`Unidad` vs `Caja x N uds`), existencias reales, selector de variante y botones `Agregar al carrito` / `Comprar ahora`. |
| [`components/products/ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx:1) | Ficha interactiva con riel de productos, selector de variantes y barra fija móvil, pero con acordeones y textos de filtros de agua. | **Adaptar** | Incorporar: 1) **Guía de medición canina** (qué medir en el perro —cuello, pecho, largo de lomo en `cm` o peso en `kg`— cuando el artículo tiene talla o porción), 2) **Indicador explícito de unidades por caja** cuando la variante es mayorista/caja, 3) Acordeones documentados de **Materiales / Ingredientes**, **Cuidados y Conservación**, **Advertencias de Uso** y **Garantía Oficial**, 4) Estado limpio de **0 reseñas** para SKUs nuevos. |
| [`components/products/CatalogExplorerClient.tsx`](components/products/CatalogExplorerClient.tsx:1) | Explorador con búsqueda instantánea, filtros por línea de agua/ecológicos y bandas de precio. | **Adaptar** | Reemplazar filtro de línea de agua/ecológicos por categorías de productos para perros y filtro de presentación (`Unidad individual` vs. `Caja / Pack mayorista`). |
| [`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:1) y [`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx:1) | Carrito lateral y página de carrito con reloj flotante de 3 días para filtro `FIL-001-IND`, upsell de cartucho `var-car-001-uni` y estado vacío que dice `"Explora nuestros sistemas de filtración... Ver Purificadores"`. | **Adaptar** | Retirar banner flotante del filtro de agua y upsell de cartucho Aragon. Actualizar carrito vacío con mensaje de Samba Pet y botón `"Ver productos para perros"`. Mostrar desglose claro de variante, unidades por empaque, subtotal y envío antes de pagar. |
| [`components/sections/B2BSection.tsx`](components/sections/B2BSection.tsx:1) | Formulario simple de texto para distribuidores de bolsas compostables y filtros Geyser. | **Adaptar** | Convertir en **Cotizador Mayorista Multi-Referencia (`Cotizar por volumen`)**: permitir seleccionar múltiples SKUs/presentaciones del catálogo de Samba Pet, definir cantidades por referencia (aplicando mínimos y escalas mayoristas cuando estén definidas), calcular subtotal estimado y enviar una sola solicitud estructurada que se guarda en el CRM y panel Admin. |
| [`components/sections/ManufacturingSection.tsx`](components/sections/ManufacturingSection.tsx:1) | Reproduce `/video/All-Filters.Cl __ Sistema de agua filtrada Geyser Euro.mp4` y 6 etapas del polímero Aragon. | **Adaptar** | Retirar video de filtro Geyser. Mostrar la planta industrial de Samba Pet usando las fotografías reales autorizadas ([`public/images/facility.webp`](public/images/facility.webp), [`public/images/packing.webp`](public/images/packing.webp), [`public/images/sealing.webp`](public/images/sealing.webp), [`public/images/lineup.webp`](public/images/lineup.webp)) y las etapas de producción industrial canina. |
| [`components/sections/BrandFilmSection.tsx`](components/sections/BrandFilmSection.tsx:1) | Reproduce `/video/Man_filtering_tap_water_1080p_20261027212155.mp4` y 6 estudios de laboratorio de cloro/bacterias en agua. | **Adaptar** | Retirar video de agua de grifo y estudios de Geyser. Transformar en sección de **Transparencia de Materiales, Dimensiones y Uso Real con Perros** ([`public/images/bond.webp`](public/images/bond.webp), [`public/images/treat-moment.webp`](public/images/treat-moment.webp), [`public/images/made-for-them.webp`](public/images/made-for-them.webp)). |
| [`components/sections/QualitySection.tsx`](components/sections/QualitySection.tsx:1) | Slider con fotos `/images/imagenes/imagen1..3.jpeg` de filtros y calculadora `"¿Cuánto gastaste en botellones este mes?"`. | **Adaptar** | Retirar calculadora de botellones. Reemplazar por **Calculadora Interactiva de Talla y Ración Diaria para tu Perro** (en `cm` y `kg`/`g`) y estándares de calidad industrial de Samba Pet. |
| [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:1) | Carga inicialmente 357 reseñas simuladas (`generateStorefrontReviews357()`) de filtros y desechables. | **Adaptar** | Eliminar la carga por defecto de las 357 reseñas de VIDECOL. Mostrar **0 reseñas** cuando un SKU nuevo aún no tiene opiniones verificadas, con estado vacío honesto e invitación a calificar con número de pedido real (`ORD-2026-XXXXXX`). |
| [`components/sections/FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx:1) | CTA final `"¿Cuánto gastaste en botellones este mes? Llena la jarra en tu llave con Geyser Euro"`. | **Adaptar** | Rebrandear con [`public/images/made-for-them.webp`](public/images/made-for-them.webp), logo de Samba Pet y botones `"Ver productos para perros"` y `"Cotizar por volumen"`. |
| [`components/ui/WhatsAppFloat.tsx`](components/ui/WhatsAppFloat.tsx:1) | Botón flotante con `aria-label="Escribir por WhatsApp a VIDECOL"` y handle fallback `quavite-chrome-pro`. | **Adaptar** | Actualizar `aria-label="Escribir por WhatsApp a Samba Pet"` y telemetría al catálogo de Samba Pet. |

### 1.3 Pantallas del Panel de Administración (`app/admin/` y `components/admin/`)

| Pantalla / Módulo | Estado Actual | Decisión | Acción Técnica Detallada para SAMBA PET |
| :--- | :--- | :--- | :--- |
| [`app/admin/page.tsx`](app/admin/page.tsx:1), [`app/admin/shipping/page.tsx`](app/admin/shipping/page.tsx:1), [`app/admin/orders/[id]/page.tsx`](app/admin/orders/[id]/page.tsx:1) | Títulos `Panel de Administración Empresarial · Quavite Colombia` y `TRAZABILIDAD 360° · VIDECOL`. | **Adaptar** | Rebrandear títulos, encabezados y colores de acento a **Samba Pet · Centro de Operaciones**, manteniendo el aislamiento Zero-Trust y trazabilidad 360°. |
| [`components/admin/AdminLoginGate.tsx`](components/admin/AdminLoginGate.tsx:1) | Login de 2 pasos (Contraseña + TOTP Microsoft Authenticator RFC 6238 + 8 códigos de recuperación). | **Reutilizar / Adaptar** | Conservar motor 2FA TOTP; aplicar logo de Samba Pet, paleta Azul Tinta `#192B46` / Naranja Quemado `#B94417` y cuentas de staff de Samba Pet. |
| [`components/admin/AdminProductsSection.tsx`](components/admin/AdminProductsSection.tsx:1) | CRUD de productos con `SUGGESTED_CATEGORIES` de filtros/vasos, prefijos `FIL/CAR/KIT/ECO` y soporte de `packVariants` (`unitsPerPack`). | **Adaptar** | Actualizar categorías sugeridas al catálogo canino (`Snacks y Galletas Horneadas`, `Alimento Seco y Nutrición`, `Empaques y Dispensadores`, `Accesorios y Paseo`), guías de tallas/medición y equivalencia de inventario unidad/caja (`unitsPerPack` + `baseStockVariantId`). |
| [`components/admin/AdminInventorySection.tsx`](components/admin/AdminInventorySection.tsx:1) | Kardex multi-bodega (`onHand = available + committed + unavailable`), entradas, ajustes, transferencias y alertas de bajo stock. | **Reutilizar / Adaptar** | Conservar el motor contable de inventario; mostrar claramente la unidad base y las presentaciones por caja que descuentan del mismo stock físico. |
| [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1) | 16 módulos (Dashboard, Pedidos, Pagos, Carritos Abandonados, Productos, Inventario, Bodegas, Compras, Clientes/CRM, Reseñas, Envíos, Devoluciones/RMA, Descuentos, Analítica, Configuración, Auditoría). | **Adaptar** | Rebrandear a **Samba Pet**, actualizar cuentas y roles RBAC propios de Samba Pet, permitir visualizar solicitudes de **Cotizar por volumen** en el módulo CRM/Pedidos y convertir una cotización mayorista por cajas en un pedido real con descuento automático de inventario según equivalencia. |

### 1.4 Motor de Comercio, Base de Datos, Correos y Activos (`lib/` y `public/`)

| Archivo / Activo | Estado Actual | Decisión | Acción Técnica Detallada para SAMBA PET |
| :--- | :--- | :--- | :--- |
| [`lib/utils/site.ts`](lib/utils/site.ts:1) | Configurado para `VIDECOL PRODUCTOS ECOLÓGICOS SAS` (`NIT 901.674.642`), logo `/brand/logo-videcol.png`, WhatsApp `"Quiero saber si este filtro sirve para mi grifo"`. | **Adaptar** | Configurar `name: "Samba Pet"`, `legalName: "SAMBA PET S.A.S."`, `logo: "/brand/logo.png"`, `ogImage: "/og-image.jpg"`, mensaje de WhatsApp para productos de perros y navegación oficial (`Ver productos para perros`, categorías confirmadas, `Cotizar por volumen`, `Rastrear mi pedido`). |
| [`lib/commerce/types.ts`](lib/commerce/types.ts:1) | `BusinessLine = "WATER_FILTERS" \| "ECOLOGICAL_PRODUCTS"` y `BUSINESS_LINE_LABELS` de filtros/desechables. | **Adaptar** | Actualizar etiquetas y tipos de línea de negocio para las líneas caninas de Samba Pet (manteniendo compatibilidad en lectura de snapshots históricos) y añadir estructura `quoteItems` en `CustomerLeadFormDetails` para cotizaciones B2B multi-referencia. |
| [`lib/commerce/seed.ts`](lib/commerce/seed.ts:1), [`lib/shopify/mock.ts`](lib/shopify/mock.ts:1), [`lib/commerce/production-snapshot.json`](lib/commerce/production-snapshot.json:1) | Semilla con 6 productos VIDECOL (`FIL-001`, `CAR-001`, `ECO-001..004`), 12 reseñas pre-publicadas, staff `@videcol.co` y snapshot de órdenes antiguas. | **Retirar datos VIDECOL / Adaptar** | Reemplazar catálogo semilla por los productos reales de **Samba Pet** para perros con sus variantes por **unidad** y por **caja** vinculadas mediante `baseStockVariantId` y `unitsPerPack`, `reviews: []` (0 reseñas iniciales), bodegas de Samba Pet, proveedores industriales y staff `@sambapet.co`. |
| [`lib/reviews/data.ts`](lib/reviews/data.ts:1) y [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts:1) | 357 reseñas sintéticas y `defaultCount: 130` / `defaultRating: 4.8` para `quavite-chrome-pro`. | **Retirar / Adaptar** | Eliminar conteos por defecto fabricados (`defaultCount: 0`, `defaultRating: 0` cuando no hay reseñas verificadas en BD) y desactivar las 357 reseñas de filtros de agua. |
| [`lib/commerce/email.ts`](lib/commerce/email.ts:1) | 4 plantillas HTML/texto (`ABANDONED_CART_RECOVERY`, `ORDER_CONFIRMATION`, `SHIPMENT_UPDATE`, `B2B_INQUIRY`) con remitente `VIDECOL` / `Quavite Colombia`, color `#047857` y textos de boquilla de grifo `M22 × 1`. | **Adaptar** | Rebrandear todas las plantillas a **SAMBA PET**, incluir el logo oficial, paleta `#192B46` y botón `#B94417` con texto blanco, remitente `Samba Pet Colombia`, detalle de presentación en líneas de pedido y soporte posventa para perros. |
| [`public/brand/logo.png`](public/brand/logo.png), [`public/logo.png`](public/logo.png), [`public/og-image.jpg`](public/og-image.jpg), [`public/images/products/*.webp`](public/images/products) | **Activos oficiales de Samba Pet ya presentes en el repositorio** (logo circular con 3 perros, foto OG de Galletas de Hígado con Golden Retriever, fotos de planta industrial y empaques reales). | **Reutilizar** | Vincular como activos principales en toda la tienda, checkout, admin, correos, metadatos OpenGraph/WhatsApp y rótulos logísticos. |
| [`public/video/All-Filters.Cl __ Sistema de agua filtrada Geyser Euro.mp4`](public/video) y [`public/video/Man_filtering_tap_water_1080p_20261027212155.mp4`](public/video) | Videos promocionales de filtros de agua Geyser Euro. | **Retirar** | Desvincular de todos los componentes y retirar del bundle público de Samba Pet. |

---

## 2. Identidad Visual y Sistema de Diseño Centralizado desde el Logo de Samba Pet

### 2.1 Auditoría del Logo Oficial ([`public/brand/logo.png`](public/brand/logo.png) / [`public/logo.png`](public/logo.png))
El logo oficial de **Samba Pet** (`SAMBA Pets`) está presente en [`public/brand/logo.png`](public/brand/logo.png) (`500×500 px`, formato circular con fondo blanco limpio), [`public/brand/icon-512.png`](public/brand/icon-512.png) y [`public/brand/apple-icon.png`](public/brand/apple-icon.png). Presenta a tres perros sonrientes (Golden Retriever en ocre dorado `#D69A4A`, Husky Siberiano en espresso `#4B2417` y Pastor/Akita en crema `#E5D2B5`) sobre el logotipo tipográfico **`SAMBA Pets`** en marrón espresso profundo (`#4B2417`).

- **Proporciones y Área de Seguridad:**
  - Mantener relación de aspecto `1:1` (`object-contain`) sin recortes circulares agresivos que corten las orejas o el texto `Pets`, garantizando un área de aislamiento mínima equivalente al `12 %` del diámetro del emblema (`padding: 4px` en móvil, `6px` en escritorio).
- **Legibilidad en Pantalla Pequeña y en Etiqueta Impresa en Blanco y Negro (`10×15 cm`):**
  - En pantallas móviles (`320px–430px`), acompañar el isotipo circular (`40×40 px`) con el texto nítido **`SAMBA PET`** en `font-display` para lectura instantánea incluso a tamaño reducido.
  - En la guía de envío / rótulo logístico ([`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:219)), aplicar una versión monocromática de alto contraste (`filter: grayscale(100%) contrast(145%)`) junto al encabezado tipográfico `SAMBA PET COLOMBIA` en negro puro (`#000000` sobre `#FFFFFF`) con bordes de `2px solid #000000`, garantizando nitidez total en impresoras térmicas de etiquetas en blanco y negro.

### 2.2 Paleta Centralizada y Accesibilidad WCAG AA ([`app/globals.css`](app/globals.css:7))
Se centralizará el tema en [`app/globals.css`](app/globals.css:7) mediante variables CSS en `@theme` para que cambiar un token actualice toda la aplicación (tienda, carrito, checkout y admin):

| Token Semántico | Variable CSS (`@theme`) | Valor Hex | Uso en la Interfaz | Contraste WCAG |
| :--- | :--- | :--- | :--- | :--- |
| **Azul Tinta (Primario Navegación y Títulos)** | `--color-ink` / `--color-char` | `#192B46` | Cabecera, títulos `display-*`, pie de página oscuro, encabezados de tablas y rótulos | **13.8 : 1** sobre `#FFFFFF` / **12.9 : 1** sobre `#FFF8F0` (AAA) |
| **Naranja Quemado (Botón Principal CTA)** | `--color-cta` / `--color-sage-deep` | `#B94417` | Botón principal (`.btn-primary`: `Ver productos para perros`, `Agregar al carrito`, `Pagar ahora`) con texto blanco `#FFFFFF` | **5.42 : 1** con texto `#FFFFFF` (Cumple WCAG AA texto normal y grande) |
| **Naranja Quemado Hover / Activo** | `--color-cta-hover` / `--color-sage-hover` | `#963510` | Estado `:hover` y `:active` del botón principal y foco de teclado `:focus-visible` | **7.18 : 1** con texto `#FFFFFF` (AAA) |
| **Marfil Cálido (Fondo Principal)** | `--color-bone` | `#FFF8F0` | Fondo general de páginas, contenedores editoriales y secciones de catálogo | Base luminosa cálida alineada con el empaque real de Samba Pet |
| **Marfil Suave / Crema (Superficies Secundarias)** | `--color-bone-2` / `--color-sage-light` | `#F7EFE4` | Fondos de tarjetas secundarias, píldoras inactivas, resumen de carrito y paneles | Contraste suave con bordes `--color-line` |
| **Blanco Puro (Fichas y Tarjetas)** | `--color-surface` | `#FFFFFF` | Tarjetas de producto (`ProductCard`), modales, inputs de checkout y fichas técnicas | **12.6 : 1** con texto `#273447` (AAA) |
| **Grafito (Texto de Cuerpo)** | `--color-body` / `--color-mute` | `#273447` | Texto de párrafos, especificaciones técnicas, tablas de tallas y descripciones | **12.6 : 1** sobre `#FFFFFF` y **11.8 : 1** sobre `#FFF8F0` (AAA) |
| **Espresso & Ocre Logo (Acentos de Marca)** | `--color-brand-espresso` / `--color-sand` | `#4B2417` / `#D69A4A` |Detalles de insignia extraídos directamente del logo oficial de Samba Pet | Armonía cromática entre logo, empaques kraft y UI |

---

## 3. Reconstrucción del Catálogo Alrededor de los Productos para Perros

### 3.1 Limpieza Total de Rastro de VIDECOL
1. **Retiro de productos y referencias de agua/desechables:** Eliminar del estado inicial ([`lib/commerce/seed.ts`](lib/commerce/seed.ts:594), [`lib/shopify/mock.ts`](lib/shopify/mock.ts:75), [`lib/commerce/production-snapshot.json`](lib/commerce/production-snapshot.json:1)) las referencias `FIL-001` (Purificador Geyser Euro), `CAR-001` (Cartucho Aragon), `ECO-001` (Vasos bagazo), `ECO-002` (Contenedores), `ECO-003` (Cubiertos CPLA) y `ECO-004` (Bolsas de maíz).
2. **Retiro de textos, cupones y animaciones de agua:** Eliminar menciones a `Geyser`, `Aragon`, `cloro`, `litros`, `3.000 L`, `botellones`, `grifo`, `M22 × 1`, `M24 × 1`, `plomería`, `VIDECOL5` y `AGUAPURA10` en componentes, correos, políticas y tests.
3. **Retiro de reseñas heredadas:** Vaciar `RESTORED_PUBLISHED_REVIEWS` en [`lib/commerce/seed.ts`](lib/commerce/seed.ts:29) y desactivar la carga automática de [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts:1) en producción para que **todo SKU nuevo inicie con `0` reseñas**.

### 3.2 Estructura del Catálogo Confirmado de Samba Pet (Con Fotografías Reales Autorizadas en `public/images/`)
Se estructurarán las categorías únicamente a partir de los productos reales para perros cuyas fotografías autorizadas de producto, planta y uso con perros ya reposan en [`public/images/products/`](public/images/products) y [`public/images/`](public/images):

1. **Categoría 1: Snacks y Galletas Horneadas (`Snacks Horneados`)**
   - **Producto:** *Galletas de Hígado Horneadas para Perros · Samba Pet* (`handle: "galletas-de-higado-samba-pet"`, `reference: "SNK-001"`)
   - **Fotografías reales:** [`public/images/products/liver-biscuits-1.webp`](public/images/products/liver-biscuits-1.webp) (empaque junto a Golden Retriever), [`public/images/products/liver-biscuits-2.webp`](public/images/products/liver-biscuits-2.webp) (mano sacando galleta en forma de estrella del pouch con cierre hermético), [`public/images/treat-moment.webp`](public/images/treat-moment.webp) (perro recibiendo el snack).
   - **Variantes y Equivalencia de Inventario (`baseStockVariantId` + `unitsPerPack`):**
     - `SNK-001-UND`: **Bolsa Doypack Resellable x 200 g (1 Unidad)** — `unitsPerPack: 1`, `baseStockVariantId: null`, `stockUnitLabel: "bolsa x 200 g"`.
     - `SNK-001-PACK3`: **Pack Ahorro x 3 Bolsas (600 g · 3 Unidades)** — `unitsPerPack: 3`, `baseStockVariantId: "var-snk-001-und"`, `stockUnitLabel: "pack x 3 bolsas (600 g)"`.
     - `SNK-001-CAJA12`: **Caja Mayorista x 12 Bolsas (2,4 kg · 12 Unidades)** — `unitsPerPack: 12`, `baseStockVariantId: "var-snk-001-und"`, `stockUnitLabel: "caja x 12 bolsas (2,4 kg)"`.
   - **Guía de Medición y Ración Diaria por Talla/Peso del Perro:** Explica cómo pesar o medir al perro en **`kg`** y **`cm`** (altura a la cruz y contorno de pecho) para elegir la ración diaria recomendada:
     - *Talla Pequeña (2 – 10 kg · 20 – 35 cm a la cruz):* 2 a 4 galletas/día.
     - *Talla Mediana (11 – 25 kg · 36 – 50 cm a la cruz):* 5 a 8 galletas/día.
     - *Talla Grande / Gigante (26 – 45+ kg · 51 – 70 cm a la cruz):* 9 a 14 galletas/día.

2. **Categoría 2: Alimento Seco y Nutrición Diaria (`Alimento Seco`)**
   - **Producto:** *Alimento Seco Balanceado Horneado para Perros · Samba Pet* (`handle: "alimento-seco-horneado-perros-samba-pet"`, `reference: "ALI-001"`)
   - **Fotografías reales:** [`public/images/products/dry-food-1.webp`](public/images/products/dry-food-1.webp), [`public/images/products/dry-food-2.webp`](public/images/products/dry-food-2.webp), [`public/images/packing.webp`](public/images/packing.webp), [`public/images/lineup.webp`](public/images/lineup.webp).
   - **Variantes y Equivalencia de Inventario (`baseStockVariantId` + `unitsPerPack`):**
     - `ALI-001-UND`: **Bolsa Doypack Barrera Frescura x 1 kg (1 Unidad)** — `unitsPerPack: 1`, `baseStockVariantId: null`, `stockUnitLabel: "bolsa x 1 kg"`.
     - `ALI-001-CAJA10`: **Caja Mayorista x 10 Bolsas (10 kg · 10 Unidades)** — `unitsPerPack: 10`, `baseStockVariantId: "var-ali-001-und"`, `stockUnitLabel: "caja x 10 bolsas (10 kg)"`.
   - **Guía de Medición y Porción en Gramos (`g/día`) según Peso del Perro (`kg`):** Tabla clara en gramos por peso corporal y nivel de actividad.

3. **Categoría 3: Empaques Dispensadores y Paseo (`Empaques y Paseo`)**
   - **Producto:** *Bolsa Dispensadora Hermética de Paseo y Entrenamiento · Samba Pet* (`handle: "bolsa-dispensadora-hermetica-snacks-samba-pet"`, `reference: "ACC-001"`)
   - **Fotografías reales:** [`public/images/products/treat-pouch-1.webp`](public/images/products/treat-pouch-1.webp), [`public/images/products/treat-pouch-2.webp`](public/images/products/treat-pouch-2.webp), [`public/images/sealing.webp`](public/images/sealing.webp), [`public/images/bond.webp`](public/images/bond.webp).
   - **Variantes por Talla / Presentación y Equivalencia (`baseStockVariantId` + `unitsPerPack`):**
     - `ACC-001-S`: **Talla S/M · Paseo Diario (Capacidad 250 g · 14 × 20 cm · 1 Unidad)** — `unitsPerPack: 1`, `baseStockVariantId: null`.
     - `ACC-001-L`: **Talla L/XL · Entrenamiento Canino (Capacidad 500 g · 18 × 26 cm · 1 Unidad)** — `unitsPerPack: 1`, `baseStockVariantId: null`.
     - `ACC-001-CAJA20`: **Caja Mayorista Talla S/M x 20 Unidades** — `unitsPerPack: 20`, `baseStockVariantId: "var-acc-001-s"`, `stockUnitLabel: "caja x 20 unidades"`.
   - **Guía de Medición de Talla Canina (en `cm` y `kg`):** Instrucciones paso a paso con cinta métrica en centímetros (`cm`) sobre qué medir en el perro (contorno de cuello en `cm`, contorno de tórax/pecho detrás de las patas delanteras en `cm` y largo de lomo desde la base del cuello hasta la base de la cola en `cm`) y correspondencia por tamaño de bocado/porción.

### 3.3 Estándar Obligatorio de Cada Ficha de Producto ([`components/products/ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx:1))
Cada ficha mostrará de forma estructurada:
- **Galería fotográfica real** (producto, detalle de material/cierre y perro usando/consumiendo el artículo para dimensionar escala).
- **SKU exacto de la variante seleccionada**, **precio en COP**, **existencias disponibles en tiempo real** y **unidades por presentación** (`1 unidad` vs. `Caja x 12 unidades`).
- **Guía de Tallas y Medición Canina (`cm` / `kg`):** Bloque visual interactivo que indica exactamente qué medir en el perro y en qué unidad métrica.
- **4 bloques documentados:**
  1. *Ingredientes / Materiales y Dimensiones* (`technicalSpecs`)
  2. *Guía de Uso, Medición y Cuidados / Conservación* (`installationGuide`)
  3. *Presentación, Contenido por Caja y Advertencias* (`capacityInfo`)
  4. *Garantía Oficial de Calidad e Inocuidad Samba Pet* (`warrantyInfo`)
- **0 Reseñas Iniciales:** Cada SKU nuevo comienza con `0` reseñas hasta recibir opiniones reales verificadas contra órdenes pagadas.

---

## 4. Diseño de Experiencia Dual: Comprador B2C (Para su Perro) y Comprador B2B (Comercios / Distribuidores)

```mermaid
flowchart TD
  A[Portada Samba Pet] -->|CTA Principal: Ver productos para perros| B[Catálogo / Categoría Canina]
  A -->|CTA Mayorista: Cotizar por volumen| G[Cotizador Mayorista Multi-Referencia]
  B --> C[Ficha de Producto + Guía de Tallas en cm y kg]
  C --> D[Selección de Variante: Unidad o Caja x N uds]
  D --> E[Carrito: Muestra Presentación, Subtotal y Flete]
  E --> F[Checkout Móvil: Total, Flete, Presentación y Pago Sandbox]
  G --> H[Selección de Múltiples SKUs + Cantidades por Caja/Unidad]
  H --> I[Validación de Mínimos y Escalas Mayoristas]
  I --> J[Envío de 1 Solicitud Única al CRM PostgreSQL + Admin]
  J --> K[Conversión de Cotización en Pedido desde Admin]
```

### 4.1 Camino Corto B2C (`Portada → Categoría → Producto → Variante → Carrito → Pago`)
- **Acción Principal en toda la tienda:** El botón primario (`#B94417` con texto blanco `#FFFFFF`) utilizará el texto exacto **`Ver productos para perros`** en el Hero, navegación y estados vacíos.
- **Transparencia antes de pagar (Carrito y Checkout):**
  - En [`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:1), [`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx:1) y [`app/checkout/page.tsx`](app/checkout/page.tsx:1), cada línea mostrará explícitamente:
    - Nombre del producto + **Presentación elegida** (ej. `Caja Mayorista x 12 Bolsas · Equivalente a 12 unidades`).
    - **Subtotal de productos**, **Costo del flete (`Envío`)** según ciudad/modalidad y **Total a pagar**.
  - Teclado móvil optimizado en Checkout (`inputMode="numeric"` para cédula/NIT/celular, `type="email"` para correo, `autoComplete` estándar en dirección y selector táctil de departamento/ciudad).

### 4.2 Canal Mayorista B2B: «Cotizar por volumen» ([`app/distribuidores/page.tsx`](app/distribuidores/page.tsx:1) y [`components/sections/B2BSection.tsx`](components/sections/B2BSection.tsx:1))
- Incorporar la acción **`Cotizar por volumen`** en el Header, Hero, fichas de producto (debajo del botón de compra) y página `/distribuidores`.
- **Constructor Multi-Referencia en Una Sola Solicitud:**
  - El comprador mayorista (pet shop, clínica veterinaria, agroveterinaria o distribuidor) podrá marcar **varias referencias del catálogo de Samba Pet** (tanto presentaciones por unidad como por caja), ajustar las cantidades de cada SKU en una tabla interactiva y ver la escala mayorista aplicable:
    - *Escala Aliado Pet Shop (Mínimo 12 unidades o 1 caja):* Tarifa mayorista base (-12 % sobre precio unidad).
    - *Escala Distribuidor Veterinario (3 a 9 cajas / 36+ unidades):* Escala preferencial (-18 %).
    - *Escala Mayorista Regional (10+ cajas / 120+ unidades):* Escala institucional (-25 %).
  - Al enviar el formulario, [`submitB2BInquiryAction`](app/actions/contact.ts:1) guarda en una sola transacción el registro completo en el CRM (`db.customers` con `customerOrigin: "FORMULARIO_WEB"`, `isWholesale: true` y el arreglo estructurado de referencias y cantidades en `leadFormDetails`), envía la notificación detallada a Samba Pet y permite al administrador **convertir la cotización en pedido (`source: "WHOLESALE"`) en 1 clic desde `/admin`**.

---

## 5. Adaptación de Administración, Cobros, Inventario Unificado y Despachos

### 5.1 Usuarios, Permisos RBAC, Bodegas y Configuración Propia de Samba Pet
- **Cuentas administrativas y roles ([`lib/commerce/seed.ts`](lib/commerce/seed.ts:401)):**
  - `munarsantiago1@gmail.com` (`OWNER` — Super Admin & Propietario Samba Pet)
  - `admin@sambapet.co` / `cristian@gmail.com` / `jennifer@gmail.com` (`ADMIN_PRO` — Dirección Operativa y Financiera Samba Pet)
  - `inventario@sambapet.co` (`INVENTORY_MANAGER` — Operador Planta y Bodega Principal Bogotá `wh-bog-01`)
  - `ventas@sambapet.co` (`SALES_MANAGER` — Gerencia Comercial, Mayoristas y Contra Entrega Samba Pet)
  - `marketing@sambapet.co` (`MARKETING` — Campañas y Conversión Samba Pet)
- **Bodegas de Samba Pet:**
  - `wh-bog-01`: *Planta Industrial y Centro de Distribución Principal Samba Pet (Bogotá D.C.)*
  - `wh-med-01`: *Bodega Regional Antioquia Samba Pet (Medellín)*
  - `wh-cal-01`: *Bodega Regional Suroccidente Samba Pet (Cali)*

### 5.2 Equivalencia Real de Inventario entre Unidad y Caja (`unitsPerPack` + `baseStockVariantId`)
- El motor transaccional en [`lib/commerce/engine.ts`](lib/commerce/engine.ts:231) (`resolveStockRequirements`) ya soporta vinculación de variantes empaque a una variante base mediante `baseStockVariantId` y `unitsPerPack`:
  - Cuando un cliente compra **1 unidad** de `SNK-001-UND` (`unitsPerPack: 1`), se descuenta **`1`** unidad del stock físico de `var-snk-001-und`.
  - Cuando un cliente o distribuidor compra **1 caja** de `SNK-001-CAJA12` (`unitsPerPack: 12`, `baseStockVariantId: "var-snk-001-und"`), el motor reserva y descuenta automáticamente **`12`** unidades del **mismo inventario físico (`var-snk-001-und`)** en la bodega asignada.
  - La disponibilidad mostrada en tienda para la caja se calcula dinámicamente como `Math.floor(baseAvailable / unitsPerPack)`, impidiendo sobreventa si queda menos de una caja completa.

### 5.3 Beneficiario de Cobros, Pasarelas Sandbox y Remitente de Comunicaciones
- **Verificación de Beneficiario de Pago:**
  - En [`lib/commerce/payments.ts`](lib/commerce/payments.ts:1), [`app/checkout/page.tsx`](app/checkout/page.tsx:1) y [`app/checkout/pasarela/page.tsx`](app/checkout/pasarela/page.tsx:1), la entidad beneficiaria que figura en el checkout, en la pasarela Sandbox (Wompi / Mercado Pago) y en las instrucciones de transferencia es **`SAMBA PET S.A.S.`** (nunca VIDECOL ni Quavite).
  - Todas las pruebas se ejecutarán estrictamente en modo **`SANDBOX`** con clientes ficticios de prueba.
- **Verificación de Remitente en Comunicaciones y Documentos:**
  - **Correos ([`lib/commerce/email.ts`](lib/commerce/email.ts:425)):** Remitente `"Samba Pet Colombia"`, encabezados `"SAMBA PET S.A.S."`, asuntos `"Confirmación de Pedido Samba Pet · ORD-..."` y `"Tu selección guardada en Samba Pet"`.
  - **Guía / Rótulo de Envío 10×15 cm ([`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:219)):** Encabezado `"SAMBA PET COLOMBIA · Nutrición y Productos para Perros"`, logo en alto contraste B&W y remitente `"Planta y CEDI Principal Samba Pet · SAMBA PET S.A.S."`.

---

## 6. Plan de Pruebas E2E, Auditoría Móvil/SEO y Entregables Finales

### 6.1 Auditoría Multi-Dispositivo, Conexión Lenta, Accesibilidad y SEO
1. **Dispositivos y Red:** Pruebas en Escritorio (`1440×900`), Safari en iPhone (`390×844`) y Chrome en Android (`360×800`) simulando conexión móvil 4G lenta.
2. **Accesibilidad y UX Móvil:**
   - Contraste WCAG AA verificado (`#192B46` sobre `#FFF8F0` y `#FFFFFF` sobre `#B94417`).
   - Navegación completa por teclado (`Tab`, `Shift+Tab`, `Escape` en `CartDrawer` y menú móvil, anillo `:focus-visible` en `#B94417`).
   - Selección táctil de tallas/presentaciones con área mínima `44×44 px`, barra inferior fija de compra en móvil y teclado numérico/email apropiado en checkout.
3. **SEO y Compartición Social (WhatsApp):**
   - Títulos SEO, URLs canónicas, imagen OpenGraph `/og-image.jpg` (`1200×630` con el Golden Retriever y el empaque de Galletas de Hígado Samba Pet para previsualización al compartir por WhatsApp), JSON-LD `Organization`, `Product` y `BreadcrumbList`, [`app/sitemap.ts`](app/sitemap.ts:1) y [`app/robots.ts`](app/robots.ts:1).

### 6.2 Los 6 Recorridos Críticos de Extremo a Extremo (Automatizados en Suite TAP + Verificación en Vivo)
Se actualizará y ejecutará la suite [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) para validar determinísticamente:

1. **Recorrido 1 — Compra móvil de una variante, pago, correo de confirmación y rastreo:**
   - Selección de variante en móvil → creación de orden en `/checkout` → aprobación en pasarela Sandbox → envío de 1 correo de confirmación de **Samba Pet** → generación de guía y consulta en `/rastrear` con token firmado.
2. **Recorrido 2 — Dos compradores intentando adquirir la última unidad (Control de concurrencia):**
   - Con stock disponible `= 1`, dos compradores concurrentes intentan reservar/comprar la última unidad → el primero obtiene la reserva (`SALE_RESERVATION`) y el segundo recibe rechazo limpio por agotamiento sin inventario negativo (`available >= 0` siempre).
3. **Recorrido 3 — Notificación de pago duplicada con un único movimiento de inventario (Idempotencia de Webhooks):**
   - Recepción de 2 webhooks `APPROVED` idénticos o concurrentes de Wompi/Mercado Pago para la misma orden → el primero confirma el pago y ejecuta `SALE_COMMIT` una sola vez; el segundo se marca `duplicateIgnored: true` sin duplicar cobro, movimiento de kardex, despacho ni correo.
4. **Recorrido 4 — Carrito abandonado cuyo recordatorio se cancela cuando el cliente compra:**
   - Captura de carrito abandonado con consentimiento → envío del recordatorio #1 de **Samba Pet** → el cliente recupera el carrito y completa la compra → el carrito pasa a `CONVERTED` y los recordatorios programados #2 y #3 pasan automáticamente a `CANCELLED`.
5. **Recorrido 5 — Cotización por cajas y conversión en pedido mayorista + equivalencia unidad/caja:**
   - Solicitud desde `Cotizar por volumen` con referencias por caja (`unitsPerPack: 12`) → registro en CRM → creación/conversión del pedido en `/admin` y pago → verificación de que la venta de `1 caja` descuenta exactamente `12 unidades` del inventario base compartido (`baseStockVariantId`).
6. **Recorrido 6 — Devolución parcial (RMA) y actualización correcta de dinero, inventario y reporte:**
   - Creación de RMA parcial sobre un pedido entregado → inspección en bodega (`SEALED_NEW` con reingreso a stock o `OPEN_BOX`/`DAMAGED` a cuarentena según política) → cálculo exacto de `refundAmountCop`, actualización de `paymentStatus: "partially_refunded"`, movimiento de kardex `RETURN_RESTOCK` / `RETURN_DAMAGED` y reflejo exacto en reportes financieros del Admin.

### 6.3 Entregables de Cierre
1. **Servidor de Vista Previa Activo** y verificado de extremo a extremo siguiendo un pedido completo donde producto, logo, cobro, inventario, correo, guía `10×15 cm` y posventa pertenecen 100 % a **Samba Pet**.
2. **Capturas reales verificadas** de:
   - Portada de Samba Pet (Escritorio y Móvil)
   - Ficha de producto con guía de tallas/medición y selector Unidad vs. Caja
   - Checkout mostrando total, flete, presentación y beneficiario Samba Pet
   - Panel Admin de Samba Pet (Catálogo, Inventario unificado, Pedidos/Cotizaciones y Rótulo `10×15 cm`)
3. **Documento de auditoría [`auditoria-samba-pet.md`](auditoria-samba-pet.md)** en la raíz del proyecto (y copia en [`plans/auditoria-samba-pet.md`](plans/auditoria-samba-pet.md)) registrando para cada hallazgo: **Pantalla, Impacto, Corrección, Evidencia, Estado**, métricas reales de cobertura de pruebas y listado de cualquier material oficial pendiente por parte de la empresa (ej. NIT definitivo, cuentas bancarias reales para producción, llaves Wompi `pub_prod_` propias de Samba Pet).
