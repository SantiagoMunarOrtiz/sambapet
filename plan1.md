# Plan Maestro de Consistencia Visual, Restauración de Reseñas Conectadas al Admin, Experiencia de Compra y Auditoría Móvil 100% — VIDECOL (`plan1.md`)

---

## 1. Diagnóstico de Inconsistencias Actuales (Basado en Captura y Auditoría del Código)

1. **Botones Azules/Cian e Inconsistencia de Paleta ([`app/globals.css`](app/globals.css:8))**:
   - Actualmente en [`app/globals.css`](app/globals.css:15), los tokens centrales del tema están definidos en azul/cian (`--color-sage: #0ea5e9`, `--color-sage-deep: #0284c7`, `--color-sand: #38bdf8`) y `.btn-primary` ([`app/globals.css`](app/globals.css:158)) usa `var(--color-ink)` (`#0b1520`) con hover azul `#0284c7`.
   - En [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1127) existen botones y etiquetas en azul `#2563EB` (`bg-[#2563EB]`, `text-[#2563EB]`).
2. **Por Qué Desaparecieron las Reseñas Anteriores y Cómo se Restauran Conectadas 100% al `/admin`**:
   - **Causa raíz**: Las 36 reseñas originales publicadas (incluyendo las 6 reseñas con fotografías reales en `public/images/resenas/foto1-resena.jpeg` a `foto-resena6.jpeg`) residían en el arreglo estático `INITIAL_VERIFIED_REVIEWS` de [`lib/reviews/data.ts`](lib/reviews/data.ts:1) (commit `fb6b56a`). Al conectar [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:74) a la base de datos transaccional (`commerceDb.reviews`), `db.reviews` se inicializó vacío (`[]`) sin migrar los registros históricos al estado semilla ni a la migración en caliente de [`lib/commerce/db.ts`](lib/commerce/db.ts:51).
   - **Solución definitiva y conexión 100% con `/admin`**:
     - Recuperar desde el historial del proyecto (`fb6b56a`) las reseñas originales publicadas conservando su texto, calificación, fecha, ciudad, autor, fotografías reales (`/images/resenas/foto1-resena.jpeg`–`foto-resena6.jpeg`) y asociación exacta de producto (`quavite-chrome-pro`, `quavite-titanium-matte`, `cartucho-aragon-multietapa`), además de reseñas reales de la línea ecológica (`bolsas-biodegradables-compostables-fecula-maiz`, `vasos-ecologicos-compostables-bagazo-12oz`, `contenedores-ecologicos-bagazo-cana`, `cubiertos-ecologicos-compostables-cpla`).
     - Poblar estas reseñas directamente en `commerceDb.reviews` dentro de [`lib/commerce/seed.ts`](lib/commerce/seed.ts:725) y en la migración automática de [`lib/commerce/db.ts`](lib/commerce/db.ts:124) cuando `db.reviews` esté vacío.
     - Conectar el panel `/admin` (sección **"Reseñas de Clientes"** en [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:5035)) en tiempo real con `commerceDb.reviews`: cualquier acción del administrador (`Publicar`, `Ocultar / Rechazar`, `Eliminar`, o `+ Importar y Publicar Reseña`) actualiza inmediatamente los conteos, promedios, páginas de producto (`/products/[handle]`), catálogo (`/products`) y página dedicada (`/resenas`).
3. **Presentación Visual, Encabezado Sobredimensionado, Filtros Duplicados y Mensaje de Envío**:
   - En [`app/products/page.tsx`](app/products/page.tsx:100), el encabezado `display-l` y las dos filas separadas de filtros (categorías + colecciones) empujan los productos hacia abajo.
   - Se unificará en una sola barra limpia de filtrado (Línea de Negocio + Categorías de la línea activa) con espaciado compacto para que las tarjetas de producto se vean de inmediato en el primer pantallazo.
   - Se unificará en toda la aplicación el mensaje claro de envío:
     **`“Envío gratis pagando en línea. Contraentrega con costo de envío informado antes de confirmar.”`**

---

## 2. Arquitectura del Sistema Unificado de Botones y Paleta Verde VIDECOL

```mermaid
flowchart LR
  A[Tokens Globales app/globals.css] --> B[Primario #047857 / Hover #065F46 / Texto Blanco]
  A --> C[Secundario Borde #047857 / Fondo #ECFDF5]
  B --> D[Ver catalogo / Agregar al carrito / Comprar ahora / Finalizar compra]
  B --> E[Acciones Checkout / Recuperacion Carrito / Filtros Activos / Admin]
  F[commerceDb.reviews Seed + Migracion] --> G[Panel Admin /admin Moderacion e Importacion 100% Conectado]
  G --> H[Storefront: /resenas + /products + /products/handle]
```

### 2.1 Paleta Oficial Centralizada en [`app/globals.css`](app/globals.css:8)
- **Primary Green**: `#047857` (`--color-sage-deep: #047857`)
- **Hover & Pressed Green**: `#065F46` (`--color-sage-hover: #065F46`)
- **Light Green Background**: `#ECFDF5` (`--color-sage-light: #ECFDF5`)
- **Accent Emerald**: `#10B981` (`--color-sage: #10B981`)
- **Primary Button (`.btn-primary`)**: Fondo `#047857`, texto `#FFFFFF`, hover/active `#065F46`, altura uniforme `min-height: 2.85rem` (`46px`), radio `12px`/`999px` consistente y foco accesible `:focus-visible` en `#047857`.
- **Secondary Button (`.btn-ghost` / `.btn-secondary`)**: Borde `#047857`, fondo `#ECFDF5`, texto `#047857`, hover `#D1FAE5` con texto `#065F46`.
- **Estados Especiales**: Error/destructivo en rojo `#DC2626` (`bg-red-50 text-red-700 border-red-300`), deshabilitado en `#E2E8F0` con texto `#64748B`.

---

## 3. Plan de Ejecución Paso a Paso

### Fase 1: Sistema Unificado de Botones Verdes (`#047857` / `#065F46` / `#ECFDF5`) en Todo el Proyecto
- Actualizar [`app/globals.css`](app/globals.css:8) para reemplazar los tokens azules/cian por la paleta verde oficial de **VIDECOL** y estandarizar `.btn`, `.btn-primary`, `.btn-secondary` y `.btn-ghost`.
- Aplicar el sistema de botones verdes de forma consistente en:
  - **“Ver catálogo”**: [`components/navigation/Header.tsx`](components/navigation/Header.tsx:163), [`components/hero/Hero.tsx`](components/hero/Hero.tsx:1), [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:1).
  - **“Agregar al carrito” y “Comprar ahora”**: [`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:278), [`components/products/ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:100) (incluyendo botón directo **"Comprar ahora"** junto a **"Agregar al carrito"**), [`components/sections/ProductsSection.tsx`](components/sections/ProductsSection.tsx:1).
  - **“Finalizar compra” y notificaciones de recuperación de carrito**: [`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:331), [`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx:148).
  - **Acciones de Checkout y Pasarela de Pago**: [`app/checkout/page.tsx`](app/checkout/page.tsx:1395), [`app/checkout/pasarela/page.tsx`](app/checkout/pasarela/page.tsx:1).
  - **Filtros de categoría seleccionados**: [`app/products/page.tsx`](app/products/page.tsx:123), [`app/collections/[handle]/page.tsx`](app/collections/[handle]/page.tsx:110), [`app/search/page.tsx`](app/search/page.tsx:65), [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:535).
  - **Botones de navegación y del Panel Administrador (`/admin`)**: Reemplazar `#2563EB` por `#047857` / `#065F46` en [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:460) y [`app/admin/orders/[id]/page.tsx`](app/admin/orders/[id]/page.tsx:1).

### Fase 2: Renombrar Línea a "Desechables ecológicos" y +100 Reseñas Creíbles (No Exageradas) Conectadas 100% con `/admin`
- Actualizar el nombre de la segunda línea de negocio (`ECOLOGICAL_PRODUCTS`) a **`"Desechables ecológicos"`** en [`lib/commerce/types.ts`](lib/commerce/types.ts:19), [`lib/utils/site.ts`](lib/utils/site.ts:64), [`components/navigation/Header.tsx`](components/navigation/Header.tsx:92), [`components/footer/Footer.tsx`](components/footer/Footer.tsx:16), [`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:50), [`app/products/page.tsx`](app/products/page.tsx:118), [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:61), [`app/search/page.tsx`](app/search/page.tsx:85), [`components/sections/ProductsSection.tsx`](components/sections/ProductsSection.tsx:125), [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:535) y [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:570).
- Incorporar en [`lib/commerce/seed.ts`](lib/commerce/seed.ts:29) (`RESTORED_PUBLISHED_REVIEWS`) **108 reseñas creíbles, naturales y sin tono exagerado** (mezcla realista de `5★`, `4★` y `3★`, con comentarios cotidianos de hogares, cafeterías y negocios en Colombia) distribuidas entre:
  - **Filtros de agua y cartuchos (`WATER_FILTERS` — 56 reseñas)**: `quavite-chrome-pro`, `quavite-titanium-matte` y `cartucho-aragon-multietapa` (conservando las 6 fotografías reales `/images/resenas/foto1-resena.jpeg` a `foto-resena6.jpeg`).
  - **Desechables ecológicos (`ECOLOGICAL_PRODUCTS` — 52 reseñas)**: `bolsas-biodegradables-compostables-fecula-maiz`, `vasos-ecologicos-compostables-bagazo-12oz`, `contenedores-ecologicos-bagazo-cana` y `cubiertos-ecologicos-compostables-cpla`.
- Sincronizar automáticamente en [`lib/commerce/db.ts`](lib/commerce/db.ts:21) cuando la base de datos en memoria o en disco tenga menos de 100 reseñas, preservando pedidos, inventario y clientes actuales.

### Fase 3: Presentación Visual, Consolidación de Filtros y Mensaje Único de Envío
- En [`app/products/page.tsx`](app/products/page.tsx:80):
  - Reducir la altura y padding del encabezado del catálogo para que la grilla de productos sea visible inmediatamente sin hacer scroll excesivo.
  - Consolidar las filas duplicadas de categorías y colecciones en una única interfaz de filtrado clara (Píldoras de Línea de Negocio + Píldoras de Categoría de la línea activa).
- En [`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:359):
  - Hacer que la notificación flotante de recuperación de carrito sea compacta, discreta, fácil de cerrar (`sessionStorage` al descartar) y nunca se superponga con botones de compra ni barras inferiores.
- Aplicar de manera uniforme en banners, tarjetas de producto, carrito, checkout y confirmación el mensaje:
  **`“Envío gratis pagando en línea. Contraentrega con costo de envío informado antes de confirmar.”`**

### Fase 4: Auditoría Móvil Completa (`320px`, `375px`, `390px`, `430px`, Tablet y Escritorio) y Rendimiento
- Revisar y ajustar todas las rutas (`/`, `/products`, `/products/[handle]`, `/collections/[handle]`, `/search`, `/resenas`, `/distribuidores`, `/cart`, `/checkout`, `/rastrear`, `/admin`, `/admin/orders/[id]`):
  - Cero desbordamiento horizontal (`overflow-x: hidden`, contenedores `min-w-0`, tablas administrativas con `overflow-x-auto` contenido y tarjetas responsivas).
  - Controles táctiles cómodos (`min-h-11` / `44px`), textos legibles (`>= 16px` en inputs móviles para evitar auto-zoom en iOS Safari) y `safe-area-inset-bottom` en barras inferiores.
  - Optimización de imágenes (`sizes` responsivos, dimensiones estables `aspect-square` para evitar CLS, carga diferida `loading="lazy"` bajo el pliegue) y animaciones ligeras respetando `prefers-reduced-motion`.

### Fase 5: Verificación Funcional E2E y EvidenciaRuta por Ruta
- Ejecutar pruebas automatizadas (`npm test`), verificación de tipos (`npx tsc --noEmit`) y build de producción (`npm run build`).
- Entregar checklist de verificación ruta por ruta, explicación detallada de la restauración de reseñas y métricas de rendimiento.
