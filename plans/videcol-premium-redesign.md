# Plan Maestro — Rediseño E-Commerce Premium VIDECOL, Optimización de Conversión (CRO) e Integración Total con Admin y PostgreSQL (`Filtros-Agua`)

- **Aplicación:** `empresa-millonaria` (**VIDECOL — Productos Ecológicos SAS**)
- **Base de Datos Activa:** `Filtros-Agua` (Neon Serverless PostgreSQL `18.7`, `neondb.public`)
- **Mercado Objetivo:** Colombia (`COP`, Wompi Bancolombia, Mercado Pago, Transferencia Bancaria y Contra Entrega Coordinadora)
- **Líneas de Negocio:**
  1. `WATER_FILTERS`: Filtros de agua de grifo y cartuchos purificadores originales Geyser Aragon.
  2. `ECOLOGICAL_PRODUCTS`: Desechables ecológicos 100% biodegradables y compostables (bolsas en fécula de maíz, vasos, contenedores en bagazo de caña y cubiertos CPLA).

---

## 1. Auditoría de Diseño Actual y Hallazgos de las Capturas de Pantalla (Fase 1)

### 1.1 Causa Raíz de la Desalineación Vertical en las Tarjetas del Catálogo (Captura 1)
Al inspeccionar la captura suministrada y el código fuente en [`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:92) y [`components/sections/ProductsSection.tsx`](components/sections/ProductsSection.tsx:192), se identificaron las 4 causas exactas por las que la tarjeta central (`FIL-002-TIT` · *Purificador Quavite Titanium Matte*) queda más corta y desalineada respecto a las tarjetas vecinas (`FIL-001-IND` y `CAR-001-UNI`):

1. **Contenedores con `h-auto` en lugar de estiramiento de celda Grid (`h-full`):**
   - En [`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:92), el elemento `<article>` tenía `className="... flex h-auto w-full ..."` en vez de `h-full`.
   - En [`components/sections/ProductsSection.tsx`](components/sections/ProductsSection.tsx:192), el contenedor envolvente tenía `className="h-auto w-full"` en vez de `flex h-full w-full`.
2. **Selector de presentaciones (`Presentación:`) de altura variable según el ancho del texto:**
   - En `FIL-001-IND` (*"Kit Individual (Filtro + Cartucho Aragon)"* / *"Pack Familiar (Filtro + 3 Cartuchos)"*) y `CAR-001-UNI`, los botones usan `flex flex-wrap` y se dividen en **2 filas** (`~68px` de alto).
   - En `FIL-002-TIT` (*"Edición Titanio Mate"* / *"Pack Titanio + 2 Recambios Aragon"*), ambos botones caben en **1 sola fila** (`~32px` de alto).
   - Al no tener un slot con estructura uniforme ni `h-full` con `mt-auto` en el bloque inferior de precios y botones, toda la parte inferior de la tarjeta central sube `~36px`, rompiendo la alineación horizontal de precios y botones.
3. **Doble relleno (`padding`) en el contenedor de imagen:**
   - En [`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:101), el `<Link>` aplica `p-4 sm:p-6` (`24px`) y la imagen interna en la línea 119 aplica además `p-3` (`12px`), sumando `36px` de margen vacío por lado y reduciendo el área útil de la fotografía del producto mientras las insignias flotantes (`💧 Filtros de agua`, `★ 5.0`, `Disponible · 150 en stock`, `Sistemas de Grifo`) invaden la imagen.
4. **Títulos y resúmenes sin reserva de altura mínima uniforme:**
   - Un título de 1 línea frente a uno de 2 líneas o la ausencia de extracto de beneficios desplazaba la posición vertical del selector de presentaciones.

### 1.2 Causa Raíz del Problema en la Galería de la Página de Detalle de Producto (Captura 2)
En [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:200) (líneas 200–219):
- La página renderiza todas las imágenes del producto lado a lado en una cuadrícula estática (`<div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">`) en lugar de una galería interactiva con imagen principal destacada, miniaturas clicables, navegación anterior/siguiente, deslizamiento táctil (*swipe*) en móvil y visor de pantalla completa con zoom y teclado.

### 1.3 Inconsistencias Adicionales Detectadas en la Auditoría
- En [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:227), la insignia de línea de negocio para filtros de agua usa azul (`bg-sky-900 text-white`) en lugar de la paleta verde institucional de VIDECOL (`#047857` / `#ECFDF5`).
- En [`components/products/ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:47), cambiar de variante no actualiza el SKU visible en la cabecera ni sincroniza la imagen de la variante con la galería principal, ni ofrece barra fija (*sticky bar*) de compra rápida en móvil al hacer scroll.
- En [`app/products/page.tsx`](app/products/page.tsx:23), el catálogo filtra por línea de negocio y categoría, pero carece de controles interactivos de búsqueda instantánea, filtro por rango de precio, filtro de disponibilidad (*En stock*) y ordenamiento (*Menor precio*, *Mayor precio*, *Mejor calificados*, *Más recientes*).

---

## 2. Sistema de Diseño Premium VIDECOL (Fase 2)

- **Paleta Institucional Unificada:**
  - **Verde Primario VIDECOL (Acciones principales de compra y estados activos):** `#047857` (`hover: #065F46`, `focus-visible:ring-[#047857]`).
  - **Verde Secundario / Superficie Suave (Acciones complementarias, insignias y selectores inactivos):** Fondo `#ECFDF5`, borde `#047857/30`, texto `#047857` (`hover:bg-[#D1FAE5]`).
  - **Fondos Neutros Limpios:** Superficie de página `#F8FAFC` / `bg-bone`, tarjetas `#FFFFFF` con borde sutil `border-emerald-950/10` y sombra refinada.
  - **Eliminación de colores ajenos a la marca:** Se reemplaza `bg-sky-900` por el sistema cromático verde esmeralda de VIDECOL.

---

## 3. Arquitectura de Alineación Perfecta en `ProductCard` (Fase 3)

Cada [`ProductCard`](components/products/ProductCard.tsx:26) se estructura como un contenedor `<article className="group relative flex h-full w-full flex-col justify-between rounded-2xl border ...">` dividido en slots de geometría controlada:

```mermaid
flowchart TD
    A[Grid Cell: flex h-full w-full] --> B[Article ProductCard: flex h-full w-full flex-col justify-between]
    B --> C[Slot 1: Contenedor de Imagen aspect-square con padding optimizado e insignias limpias]
    B --> D[Slot 2: Fila SKU + Insignia Pago Contra Entrega - altura fija 24px]
    B --> E[Slot 3: Título del Producto line-clamp-2 min-h 3.25rem con tooltip completo]
    B --> F[Slot 4: Resumen de Beneficios line-clamp-2 min-h 2.5rem]
    B --> G[Slot 5: Selector de Presentación / Variantes en Grid uniforme min-h 4.5rem]
    B --> H[Slot 6: Footer Anclado mt-auto -> Precio COP + Envío + Botones 50/50 de 44px]
```

1. **Imagen optimizada sin espacio desperdiciado:** Se elimina el doble padding (`p-6` + `p-3`) dejando un encuadre limpio con `object-contain p-2.5`, logrando que el producto luzca un 35% más grande y nítido sin recortar ningún detalle.
2. **Título y beneficios con reserva de líneas (`min-h`):** Tanto si el título ocupa 1 o 2 líneas, el bloque de título reserva exactamente 2 líneas (`line-clamp-2 min-h-[3.1rem]`) y el extracto de beneficios reserva 2 líneas (`line-clamp-2 min-h-[2.35rem]`).
3. **Selector de presentaciones estandarizado:** Las opciones de presentación se disponen en una pila vertical uniforme (`grid grid-cols-1 gap-1.5 min-h-[4.35rem]`) con truncado limpio y precio por presentación, de modo que ningún producto cambie de altura por la longitud del nombre de sus variantes.
4. **Anclaje inferior (`mt-auto`):** El bloque de precio en COP, política de envío y los dos botones (`+ Agregar al carrito` y `Comprar ahora`, ambos con `h-11` / `44px` de alto) lleva `mt-auto`, garantizando alineación horizontal perfecta en toda la fila.

---

## 4. Galería Interactiva de Producto `ProductImageGallery` (Fase 4)

Se crea el componente [`components/products/ProductImageGallery.tsx`](components/products/ProductImageGallery.tsx:1) para reemplazar la vista lado a lado en [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:200):

- **En Escritorio:**
  - Escenario principal cuadrado (`aspect-square`) de alta resolución con `object-contain`, botón de ampliación (*Click-to-Zoom / Pantalla completa*), flechas `Anterior` / `Siguiente` e indicador de posición (`1 / N`).
  - Riel inferior de miniaturas interactivas con estado activo resaltado en verde `#047857` (`aria-current="true"`).
- **En Móvil:**
  - Slider táctil con soporte de gestos *swipe* (`onTouchStart` / `onTouchEnd`), indicadores de posición visibles y miniaturas táctiles sin desbordamiento horizontal.
- **Modo de Imagen Única:**
  - Si un producto tiene solo 1 imagen, oculta automáticamente las flechas y el riel de miniaturas, manteniendo el visor de zoom en pantalla completa.
- **Modal Lightbox de Pantalla Completa:**
  - Navegación por teclado (`ArrowLeft`, `ArrowRight`, `Escape`), zoom interactivo y cierre accesible.

---

## 5. Rediseño de Página de Detalle de Producto y Sincronización de Variantes (Fase 5)

Se crea [`components/products/ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx:1) integrando [`ProductImageGallery`](components/products/ProductImageGallery.tsx:1) y [`ProductPurchaseForm`](components/products/ProductPurchaseForm.tsx:10):
- Al seleccionar una presentación/variante:
  - Se actualizan instantáneamente en pantalla el **Precio en COP**, **Precio de comparación** (ahorro en `%` y `$ COP`), **SKU**, **Unidades disponibles en stock**, **Imagen de la variante** (si tiene imagen específica) y el **total del botón Agregar al carrito**.
- Incluye **barra fija inferior en móvil (*Sticky Mobile Purchase Bar*)** con precio activo y botón directo de compra, además de recomendación cruzada (*Cross-sell*) del cartucho de recambio original cuando se consulta un filtro de grifo.

---

## 6. Integración End-to-End Admin → PostgreSQL (`Filtros-Agua`) → Storefront (Fase 6)

- Cuando el propietario o administrador crea o actualiza un producto en `/admin` ([`adminCreateProductAction()`](app/actions/commerce.ts:1066) / [`adminUpdateProductAction()`](app/actions/commerce.ts:1387)):
  1. Se valida en servidor (SKU único, precios `>= 0`, HTML sanitizado con [`sanitizeStorefrontHtml()`](lib/commerce/engine.ts:1003) e imágenes validadas con [`validateSafeImageUrlOrDataUri()`](lib/commerce/engine.ts:1021)).
  2. Se persiste transaccionalmente en las tablas `products`, `product_variants` e `inventory_levels` de **`Filtros-Agua`** (PostgreSQL).
  3. Si `status === "DRAFT"` o `"ARCHIVED"`, el producto permanece oculto en la tienda pública ([`getProducts()`](lib/shopify/index.ts:51) y [`getProduct()`](lib/shopify/index.ts:76) filtran `p.status === "ACTIVE"`).
  4. Si `status === "ACTIVE"`, aparece automáticamente en `/`, `/products`, `/collections/[handle]`, `/search` y `/products/[handle]` heredando la nueva [`ProductCard`](components/products/ProductCard.tsx:26) y [`ProductImageGallery`](components/products/ProductImageGallery.tsx:1).

---

## 7. Experiencia Avanzada de Catálogo, Marketing y Conversión (Fases 7, 8, 9, 10 y 11)

- Se crea [`components/products/CatalogExplorerClient.tsx`](components/products/CatalogExplorerClient.tsx:1) dentro de [`app/products/page.tsx`](app/products/page.tsx:23) con:
  - **Búsqueda en tiempo real** por nombre, SKU, categoría o beneficio.
  - **Filtro por Línea de Negocio** (`Todas`, `💧 Filtros de agua`, `🌱 Desechables ecológicos`) y **Categoría**.
  - **Filtro por Rango de Precio en COP** (`Todos`, `Hasta $100.000`, `$100.000 – $220.000`, `Más de $220.000`) y **Solo disponibles en stock**.
  - **Ordenamiento comercial:** *Destacados / Más vendidos*, *Precio: menor a mayor*, *Precio: mayor a menor*, *Mejor calificados* y *Más recientes*.
  - **Indicadores de filtros activos** y botón **`Limpiar filtros`** con estado vacío amigable.

---

## 8. Archivos Exactos a Crear o Modificar (Fase 16)

1. **[`plans/videcol-premium-redesign.md`](plans/videcol-premium-redesign.md:1)** y **[`plan.md`](plan.md:1)** — Documento maestro de arquitectura y rediseño.
2. **[`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:1)** — Rediseño estructural con altura 100% uniforme (`h-full`), encuadre de imagen optimizado, slots de altura controlada y footer anclado (`mt-auto`).
3. **[`components/products/ProductImageGallery.tsx`](components/products/ProductImageGallery.tsx:1)** — Galería interactiva con imagen principal, miniaturas, prev/next, swipe móvil y modal zoom pantalla completa con teclado.
4. **[`components/products/ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx:1)** y **[`components/products/ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:1)** — Vista interactiva de detalle de producto con sincronización total de variante (precio, SKU, stock, galería), cross-sell de recambios y barra sticky móvil.
5. **[`components/products/CatalogExplorerClient.tsx`](components/products/CatalogExplorerClient.tsx:1)** y **[`app/products/page.tsx`](app/products/page.tsx:1)** — Explorador de catálogo con búsqueda, filtros de precio/stock, ordenamiento y cuadrícula de altura uniforme.
6. **[`components/sections/ProductsSection.tsx`](components/sections/ProductsSection.tsx:1)**, **[`app/collections/[handle]/page.tsx`](app/collections/[handle]/page.tsx:1)**, **[`app/search/page.tsx`](app/search/page.tsx:1)** y **[`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:1)** — Estandarización de contenedores Grid (`items-stretch`, `h-full`) y paleta verde VIDECOL.
7. **[`tests/postgres-production-verification.test.mts`](tests/postgres-production-verification.test.mts:1)** — Pruebas automatizadas del flujo Admin → PostgreSQL → Storefront (creación, borrador oculto, publicación, imágenes en galería, variantes, búsqueda y compra).

---

## 9. Optimización 100% Responsiva de Galería Slide y Selectores de Producto en Móvil, Tablet y Escritorio

1. **Galería Slide de Producto ([`components/products/ProductImageGallery.tsx`](components/products/ProductImageGallery.tsx:23)):**
   - **Track Deslizante Hardware-Accelerated (`translate3d`):** Reemplazar el desmontaje brusco de imagen única por un carrusel deslizante fluido con todas las imágenes en un riel `flex transition-transform duration-500 ease-[var(--ease-out-expo)]` (`transform: translate3d(-${safeIndex * 100}%, 0, 0)`), con soporte táctil `onTouchStart` / `onTouchMove` / `onTouchEnd` y botones laterales que no tapen el producto en pantallas pequeñas.
   - **Proporción y Tamaño en las 3 Versiones (Mobile, Tablet, Desktop):**
     - **Móvil (`< 640px`):** Escenario cuadrado compacto (`aspect-square max-h-[380px]`), puntos indicadores táctiles (`tablist`) + riel horizontal de miniaturas (`size-16`) centrado y con scroll suave automático hacia la miniatura activa.
     - **Tablet (`640px – 1023px`):** En [`components/products/ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx:117), activar diseño balanceado para que la galería no ocupe 900px de alto; limitar el escenario en tablet o usar grid `md:grid-cols-12` (`md:col-span-6 lg:col-span-7` y `md:col-span-6 lg:col-span-5`) para que en Tablet el usuario vea la galería y el selector de presentaciones lado a lado sin tener que hacer scroll excesivo.
     - **Escritorio (`>= 1024px`):** Escenario de alta resolución con riel de miniaturas (`size-20`) y zoom en pantalla completa con navegación por teclado (`ArrowLeft`, `ArrowRight`, `Escape`).
   - **Modal Lightbox Responsivo:** Cabecera adaptable en móvil/tablet (`line-clamp-1` en el título, botones compactos de zoom y cierre siempre visibles sin desbordar).

2. **Selector Rápido de Producto / Presentación en Ficha de Producto ([`components/products/ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx:264)) y [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:201):**
   - **Riel Deslizable de Cambio Rápido entre Productos de la Línea (*Product Switcher Slide*):** Agregar un riel horizontal interactivo (`snap-x snap-mandatory overflow-x-auto`) en la parte superior/media para que en Móvil, Tablet y Escritorio el usuario pueda deslizar y escoger rápidamente entre los productos de la línea (con miniatura, nombre claro y precio) sin que se corte ni se deforme.
   - **Tarjetas de Selección de Presentación / Variante (`Selecciona tu presentación`):** Eliminar el `truncate` que cortaba el nombre de la presentación en móvil y tablet (`"Pack Familiar (Filtro + 3 Cartuchos)"`); usar diseño de tarjeta limpia de 2 líneas con radio visual (`●` / `○`), título completo legible, badge de ahorro/unidades y precio alineado a la derecha.

3. **Tarjetas del Catálogo ([`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:29)) y Rieles de Categoría ([`components/products/CatalogExplorerClient.tsx`](components/products/CatalogExplorerClient.tsx:198), [`components/sections/ProductsSection.tsx`](components/sections/ProductsSection.tsx:138)):**
   - **Mini-Slider de Imágenes en `ProductCard`:** Cuando un producto tiene 2 o más fotos, incluir controles táctiles/puntos en la tarjeta para que en Móvil y Tablet (donde no existe `hover`) el usuario pueda deslizar o tocar para ver todas las fotos del producto desde la tarjeta.
   - **Selector de Presentación en `ProductCard`:** Evitar que el texto de la presentación se trunque agresivamente en móvil y tablet; mostrar nombre claro y precio bien proporcionado.
   - **Rieles de Línea de Negocio y Categorías:** Convertir las filas de pestañas/categorías en rieles deslizables horizontales (`overflow-x-auto snap-x no-scrollbar`) en móvil y tablet con botones de ancho completo o píldoras `shrink-0` perfectamente alineadas.

