# Plan Maestro de Arquitectura, Conversión Móvil, AppSec y Validación E2E 100 % — SAMBA PET S.A.S.

**Entidad Legal:** SAMBA PET S.A.S. · NIT `901.782.450-3`  
**Almacenamiento Aislado:** `samba-pet-enterprise-commerce-db` (`tenant: samba_pet_prod`)  
**Propietarios Inmutables (`OWNER`):** `munarsantiago1@gmail.com`, `liz@gmail.com`, `jennifer@gmail.com`  
**Paleta Oficial:** Azul Tinta `#192B46`, Naranja Quemado CTA `#B94417` (texto `#FFFFFF`), Marfil `#FFF8F0`, Blanco `#FFFFFF`, Grafito `#273447`, Espresso `#4B2417`, Ocre `#E2A856`

---

## 1. Diagramas de Arquitectura Zero-Trust y Ciclo Promocional

### 1.1 Flujo Zero-Trust de Login `/admin` con Triple Vía 2FA y Cookie Vinculada a `uaHash`

```mermaid
flowchart TD
    A[Administrador abre /admin] --> B[Paso 1: Correo Corporativo + Password]
    B --> C{Scrypt + Rate Limit IP/Email + Lockout 5 intentos}
    C -->|Falla| D[Registra intento fallido y bloquea 15 min al 5to fallo]
    C -->|Valido| E[Paso 2 Sin QR Publico: proposedSecret undefined, isFirstEnrollment false]
    E --> F{Campo unico 2FA en verifyAdminLoginCredentials}
    F -->|Via A| G[PIN Maestro 6 digitos ADMIN_SECURITY_PIN o securityPin o 202600 en dev via safeScryptEqual]
    F -->|Via B| H[Codigo Personal SAMBA-XXXX-XXXX con scrypt consumido atomicamente]
    F -->|Via C| I[Codigo TOTP 6 digitos Authenticator con ventana 30s anti-replay]
    G --> J[Emite Cookie httpOnly firmada con HMAC + uaHash]
    H --> J
    I --> J
    J --> K[Dentro de /admin autenticado: cada OWNER puede vincular o rotar su propio QR TOTP]
```

### 1.2 Motor Determinístico de Ciclo Promocional (8 Días = 7 Activos + 1 Pausa) y Paridad de Precios

```mermaid
flowchart LR
    A[Timestamp UTC Deterministico] --> B[Modulo Ciclo 8 Dias: 691200 s]
    B -->|0 a 604799 s: 7 Dias Activo| C[Campana Rotativa -5% Samba Pet Activa + Contador D:H:M:S]
    B -->|604800 a 691199 s: 1 Dia Pausa| D[Cartel Oculto Automaticamente]
    C --> E[NAVIDADPET5 / ANIONUEVOPET5 / PELUDOS5 / PREMIOS5 / SAMBAPET5]
    E --> F[Mismo Precio al Peso Exacto: Hero Movil + ProductCard + PDP + CartDrawer + Checkout]
    F --> G[Orden Mayorista NIT o Caja Excluida: Ignora cupon con 0 COP sin error HTTP 500]
```

---

## 2. Desglose Técnico por Módulo y Archivo

### Bloque 0 — Aislamiento Total de Marca SAMBA PET (Cero VIDECOL / Filtros de Agua)
1. **[`next.config.ts`](next.config.ts):**
   - Eliminar `redirects()` y `rewrites()` heredados de filtros de agua (`quavite-chrome-pro`, `kit-individual-ecologico-videcol`, `geyser-euro.mp4`, y especialmente el rewrite de `/video/video2.mp4` que interceptaba el video real de planta de Samba Pet).
2. **Componentes Administrativos y Galería ([`components/admin/AdminProductsSection.tsx`](components/admin/AdminProductsSection.tsx), [`components/admin/AdminInventorySection.tsx`](components/admin/AdminInventorySection.tsx), [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx), [`components/products/ProductImageGallery.tsx`](components/products/ProductImageGallery.tsx)):**
   - Sustituir todos los acentos verdes `#047857` / `#ECFDF5` / `emerald` de marca por la paleta oficial de Samba Pet (`#192B46`, `#B94417`, `#FFF8F0`, `#E2A856`).
   - Eliminar `"Accesorios y Paseo"` de listas de categorías y plantillas en [`AdminProductsSection.tsx`](components/admin/AdminProductsSection.tsx), dejando únicamente `"Snacks y Galletas"`, `"Alimento Seco"` y `"Cajas Mayoristas"`.
   - Reemplazar imágenes fallback `/images/products/quavite-chrome-1.webp` por `/images/products/IMG_7046.webp` y nombres CSV/textos `videcol`/`quavite` por `samba-pet`.
3. **Motor y Autenticación ([`lib/commerce/engine.ts`](lib/commerce/engine.ts), [`lib/commerce/auth.ts`](lib/commerce/auth.ts), [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts)):**
   - Actualizar `cardConfig` por defecto a `#FFF8F0`, `issuer=SAMBA%20PET` en URIs `otpauth://`, correos internos del sistema a `@sambapet.co`, y textos de reconstrucción de órdenes a `SAMBA PET S.A.S.`.

### Bloque 1 — Login `/admin` Zero-Trust y Triple Vía 2FA sin Bloqueos
1. **Limpieza de TOTP Obsoleto ([`lib/commerce/db.ts`](lib/commerce/db.ts), [`lib/commerce/seed.ts`](lib/commerce/seed.ts)):**
   - En [`normalizeHydratedState()`](lib/commerce/db.ts), limpiar cualquier `totpSecret` corrupto/heredado o sin `totpSecretFormatVersion: "samba-v2"` y desbloquear `lockedUntil` obsoletos para garantizar que `munarsantiago1@gmail.com`, `liz@gmail.com` y `jennifer@gmail.com` tengan permisos `OWNER` 100 % idénticos e inmutables y jamás queden bloqueados.
2. **Cero QR Público ([`components/admin/AdminLoginGate.tsx`](components/admin/AdminLoginGate.tsx), [`app/actions/commerce.ts`](app/actions/commerce.ts)):**
   - [`verifyAdminPasswordStep1Action()`](app/actions/commerce.ts) valida únicamente correo + contraseña con `verifyPasswordScrypt`, rate-limiting IP/email y lockout tras 5 fallos, devolviendo siempre `step: "VERIFY_TOTP"` sin generar ni exponer `secret` ni `otpauthUri`.
   - [`AdminLoginGate.tsx`](components/admin/AdminLoginGate.tsx) elimina por completo la vista pública `ENROLL_TOTP` / QR y envía siempre `proposedSecret: undefined` e `isFirstEnrollment: false` a [`completeAdminStep2TotpLoginAction()`](app/actions/commerce.ts) con el campo único `"PIN de Seguridad / Código de Recuperación / Código 2FA"`.
3. **Triple Vía de Segundo Factor ([`lib/commerce/auth.ts`](lib/commerce/auth.ts)):**
   - En [`verifyAdminLoginCredentials()`](lib/commerce/auth.ts), permitir autenticar con cualquiera de las 3 vías incluso cuando `activeTotpSecret` está presente:
     - **Vía A:** PIN Maestro (`process.env.ADMIN_SECURITY_PIN` o `matchedStaff.securityPin` o `202600` en entorno no productivo) comparado con `safeScryptEqual`.
     - **Vía B:** Cualquiera de los 8 códigos de recuperación `SAMBA-XXXX-XXXX` (`generateMfaRecoveryCodes` actualizado a prefijo `SAMBA-`), verificados con scrypt en tiempo constante y consumidos atómicamente.
     - **Vía C:** Código TOTP de 6 dígitos con protección anti-replay de 30 s (`verifyTotpCodeWithReplayProtection`).
   - Enrolamiento/regeneración/reinicio de QR TOTP habilitado exclusivamente dentro de `/admin` con sesión autenticada (`EnterpriseAdminClient.tsx` -> modal `"Mis Accesos"`).
   - Validación de `uaHash` (`computeUserAgentHash`) en todas las Server Actions y rutas API protegidas.

### Bloque 2 — Nueva Versión Móvil (`md:hidden`) en Hero y PDP
1. **Hero Móvil en [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx):**
   - Escritorio (`hidden md:block`): conserva intacta la secuencia interactiva de 216 frames del Golden Retriever en `<canvas>`, evitando precargar los fotogramas de canvas cuando `window.innerWidth < 768` para proteger LCP móvil (`<= 1.8 s`).
   - Móvil (`md:hidden`):
     - Marquesina superior continua (`#192B46` / `#FFF8F0` / `#E2A856`) con cobertura nacional en los 32 departamentos.
     - Escenario deslizable `1:1` (`aspect-square w-full object-contain`, `1080x1080`, `CLS = 0`) sobre `#FFF8F0` con fotos reales del Doypack kraft (`IMG_7046.webp`, `IMG_7047.webp`, `IMG_7050.webp`, `IMG_7055.webp`, `IMG_7057.webp`, `IMG_7051.webp`, `IMG_7036.webp`, `intro-imagen.webp`, `slide-1.webp`), swipe táctil y primera imagen con `priority` + `fetchPriority="high"`.
     - Pestañas laterales ultra-sutiles al ras (`w-5`, `‹` y `›` con pulso suave) sin tapar el empaque.
     - Barra externa inferior de progreso segmentada tipo Stories + `"‹ Anterior"` | `"Desliza · 1/N"` | `"Siguiente ›"` + riel `snap-x` de miniaturas numeradas `size-16` (`1..N`).
     - Píldora de confianza + `★★★★★` conectada al panel de reseñas con conteo real honesto, titular con `|`, tarjeta de Precio y Promoción (contador en vivo 7d/1d, precio con bono, precio regular tachado y botón `"▶ Video en planta"` que monta `/video/video-intro2.mp4` con `preload="metadata"` bajo demanda), CTA `#B94417` de ancho completo y grilla secundaria de 2 columnas (`"🐾 Encuentra su alimento"` y `"Cotizar por cajas"`).
2. **PDP Móvil en [`components/products/ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx) y [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx):**
   - Marquesina móvil superior (`md:hidden`).
   - Carrusel selector de otros productos ubicado debajo del bloque principal de compra en móvil (`md:hidden` abajo, `hidden md:block` arriba).
   - Píldora de confianza + estrellas verificadas arriba del título en móvil (`md:hidden`) y sincronización optimista instantánea (`0 ms`) de galería al cambiar variante/presentación.

### Bloque 3 — Galería 1:1 Universal Sin Controles Sobre las Fotos
- En [`components/products/ProductImageGallery.tsx`](components/products/ProductImageGallery.tsx) y [`components/products/ProductCard.tsx`](components/products/ProductCard.tsx):
  - Lienzo cuadrado `1:1` a 100 % de ancho (`aspect-square w-full`, `object-contain`, fondo `#FFF8F0`, sin `max-h-[350px]`).
  - Cero controles, contadores `"1 / N"`, botones `"Ampliar"` o insignias dentro del área de la foto: solo pestañas laterales ultra-delgadas (`w-5`/`w-6`) al borde; barra Stories (`role="tablist"`), botones `"Anterior / Siguiente foto"`, botón `"Ampliar"` (lightbox con zoom y teclado `Escape`/Flechas) y miniaturas/metadatos en su barra externa dedicada.

### Bloque 4 — Ciclo Promocional Rotativo (7 Días Activo / 1 Día Pausa)
- En [`lib/utils/index.ts`](lib/utils/index.ts), [`lib/commerce/seed.ts`](lib/commerce/seed.ts), [`lib/commerce/engine.ts`](lib/commerce/engine.ts), [`CartDrawer.tsx`](components/cart/CartDrawer.tsx), [`ProductCard.tsx`](components/products/ProductCard.tsx), [`ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx) y [`app/checkout/page.tsx`](app/checkout/page.tsx):
  - Ciclo determinístico de `691.200 s` (`604.800 s` activo con cuenta regresiva `DÍAS:HORAS:MIN:SEG` + `86.400 s` de pausa con ocultamiento automático del cartel).
  - Campañas `-5 %` de Samba Pet validadas en servidor: `NAVIDADPET5`, `ANIONUEVOPET5`, `PELUDOS5`, `PREMIOS5`, `SAMBAPET5`.
  - Paridad exacta al peso entre portada, tarjeta, ficha, carrito y checkout; órdenes mayoristas o ítems excluidos ignoran el cupón de sesión con `discountAmountCop = 0` sin error HTTP 500.

### Bloque 5 — Header, Borde Inferior, Carrito Estable, Buscador Canino y Checkout en 32 Departamentos
1. **[`Header.tsx`](components/navigation/Header.tsx), [`WhatsAppFloat.tsx`](components/ui/WhatsAppFloat.tsx), [`ShopifyAnalytics.tsx`](components/layout/ShopifyAnalytics.tsx):**
   - Header sólido y sin desbordes entre `320 px–430 px` y portátiles `1348 px` con los 3 botones limpios.
   - Coordinación de capas inferiores (`bottom-24` en WhatsApp cuando hay barra fija inferior, ocultamiento de píldoras redundantes cuando hay aviso de cookies o sticky bar móvil).
2. **[`CartDrawer.tsx`](components/cart/CartDrawer.tsx):**
   - Footer compacto con precio final por línea, flete y un solo botón principal `"Continuar al pago · $Total"`, espacio amplio para ítems, controles `(-/+)` y `"Eliminar"` libres de error React `#441`, `inert` + `pointer-events-none` cerrado, y enlaces con SKU (`/products/${handle}?sku=${sku}`).
3. **Buscador Canino ([`lib/utils/index.ts`](lib/utils/index.ts), [`lib/shopify/index.ts`](lib/shopify/index.ts), [`CatalogExplorerClient.tsx`](components/products/CatalogExplorerClient.tsx)):**
   - Normalización NFD sin tildes, filtrado de conectores (`"para"`, `"de"`, `"con"`, etc.) y expansión bidireccional de sinónimos caninos (`higado`↔`hígado`, `premio`↔`galleta`↔`snack`, `cachorro`↔`pequeño`, `comida`↔`alimento`↔`croqueta`, `patas`↔`colágeno`, `oreja`↔`masticable`, `caja`↔`mayorista`).
4. **Checkout en 32 Departamentos, Wompi COD y Mercado Pago ([`app/checkout/page.tsx`](app/checkout/page.tsx), [`lib/commerce/carriers.ts`](lib/commerce/carriers.ts), [`app/api/v1/checkout/mercadopago/route.ts`](app/api/v1/checkout/mercadopago/route.ts), [`lib/commerce/payments.ts`](lib/commerce/payments.ts)):**
   - Estructura limpia en 2 bloques (`"1. Entrega"` y `"2. Pago"`), catálogo completo de los **32 departamentos de Colombia + Bogotá D.C.** (incluyendo Ubaté, Leticia, Urrao y opción de municipio personalizado).
   - Cotización determinística síncrona antes de renderizar el total para que selector, resumen y botón (`whitespace-normal`) coincidan al peso exacto.
   - `WOMPI` como pasarela predeterminada en `COD_SHIPPING_PREPAID`.
   - Cero PII guardado en `sessionStorage`/`localStorage`.
   - Mercado Pago sin títulos de variante duplicados, reconstrucción multi-instancia con metadata de `SAMBA PET S.A.S.`, sincronización en vivo hacia `/admin` y soporte de Contra Entrega.

### Bloque 6 — Core Web Vitals 99/100, UTC, CSP, Manifest, JSON-LD, `/admin` y Cortacircuitos BD
1. **[`app/page.tsx`](app/page.tsx):** `next/dynamic` para secciones debajo del primer pantallazo y recorte del payload RSC inicial de tarjetas (excluyendo campos largos exclusivos de PDP).
2. **Fechas UTC y WCAG 100/100:** `timeZone: "UTC"` en todos los formateadores SSR/CSR (`ReviewsSection.tsx`, pedidos, `/rastrear`), `inert` en paneles cerrados, contraste y áreas táctiles `>= 24 px`.
3. **CSP, PWA y SEO ([`next.config.ts`](next.config.ts), [`app/api/v1/csp-report/route.ts`](app/api/v1/csp-report/route.ts), [`app/manifest.ts`](app/manifest.ts), [`app/layout.tsx`](app/layout.tsx)):**
   - Eliminar `frame-ancestors` de `Content-Security-Policy-Report-Only`, sin hashes SHA-256 bloqueantes en la política activa, endpoint `/api/v1/csp-report`, `app/manifest.ts` con `theme_color: "#192B46"` e iconos de Samba Pet, y JSON-LD `Organization` + `WebSite` en `app/layout.tsx`.
4. **Panel `/admin` y Cortacircuitos PostgreSQL `< 5 ms` ([`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx), [`AdminInventorySection.tsx`](components/admin/AdminInventorySection.tsx), [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts), [`lib/commerce/db.ts`](lib/commerce/db.ts)):**
   - Eliminación permanente en 1 clic de productos y pedidos pagados de prueba sin error `#441` y sin reconstrucción desde Mercado Pago, contadores de Pedidos alineados con órdenes confirmadas reales y tabla de inventario en Inicio responsiva en móvil y escritorio.
   - Cortacircuitos `< 5 ms` ante cuota excedida o caída de red en Neon PostgreSQL y deduplicación de hidratación concurrente en memoria.

### Bloque 7 — Validación E2E al 100 % y Reporte en [`final.md`](final.md)
- `npx tsc --noEmit` (0 errores), `npm run lint` (0 errores), `npm test` sobre [`tests/samba-pet-e2e.test.mts`](tests/samba-pet-e2e.test.mts) ampliado con todas las aserciones nuevas, `npm run build` limpio al 100 %, y bitácora completa cambio por cambio en [`final.md`](final.md).
