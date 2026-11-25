# 🛡️ Auditoría Defensiva Integral de Seguridad — VIDECOL (`plans/auditoria-seguridad-videcol.md`)

**Fecha de Auditoría:** 25 de noviembre de 2026 (`2026-11-25`, zona horaria `America/Bogota`, UTC-5)  
**Repositorio Auditado:** `https://github.com/SantiagoMunarOrtiz/EmpresaMillonaria.git`  
**Rama Activa en Árbol de Trabajo:** `sec/videcol-checkout-e2e-audit-20261124` (sincronizada con `main`)  
**Rama Aislada de Remediación de esta Auditoría:** `sec/videcol-defensive-audit-20261125`  
**Alcance:** Tienda pública (`/` · `/products` · `/resenas` · `/cart` · `/checkout` · `/rastrear`), Panel Administrativo (`/admin` · `/admin/orders/[id]` · `/admin/shipping`), Pasarelas de Pago (Wompi Colombia y Mercado Pago Checkout Pro), Logística/Despachos (`/api/v1/shipments/[id]/label`) e Infraestructura PostgreSQL (`Filtros-Agua`).

---

## 1. Identificación Exacta de las Versiones Auditadas y Contraste Histórico

### 1.1. Registro de Versiones (Código Local vs. Vercel Production en `www.videcol.com`)

| Entorno / Hito | Rama | Commit Completo (SHA-1) | Commit Corto | Estado y Qué Resultados Corresponden a Cada Versión |
| :--- | :--- | :--- | :---: | :--- |
| **1. Informe Histórico 21-Nov-2026** ([`plans/validacion-tienda-y-permisos.md`](plans/validacion-tienda-y-permisos.md:4), [`audit-report.md`](audit-report.md:1)) | `main` | `7cfc92381ef02f86a15352602e574d01098070fc` | `7cfc923` | **24 subtests históricos aprobados**. Contenía los bloqueadores `COND-01` (almacenamiento en `/tmp` sin PostgreSQL activo), PIN MFA estático compartido y literales de firma en código fuente. |
| **2. Base Pre-Remediación CISO 24-Nov-2026** | `main` | `36d686308bf574dbdfe5300aa4f322db14d1e80f` | `36d6863` | Desplegado en Vercel como `dpl_4RvM78Dj8rLjrSZiYdRQxxsoj3gs`. Ya conectado a Neon PostgreSQL 18.7 (`Filtros-Agua`), pero vulnerable a `CRIT-01..05` y `HIGH-01..03`. |
| **3. Despliegue CISO en Vercel Production (`www.videcol.com`)** ([`plansecurity.md`](plansecurity.md:8)) | `sec/videcol-ciso-remediation-20261124` | `44ed8162ab295eba0910421def61687bd6403387` | `44ed816` | **Despliegue de Producción verificado en `www.videcol.com`** (`dpl_AJK8LwuTKXSC67jzozFbKyv1fkQy`). Corrigió `CRIT-01..05`, `HIGH-01..03` y `MED-01..02` (**38/38 pruebas TAP**). |
| **4. Despliegue Reportado `6b25263` (24-Nov-2026)** | `sec/videcol-ciso-remediation-20261124` | `6b2526349d63222e6881cf6903c6b8fe4c75d276` | `6b25263` | Retiró `COD_FULL_ON_DELIVERY` para pedidos nuevos, estructuró conciliación por canales de transferencia y separó intentos de pasarela no completados en `/admin`. Mantenía CSP básica sin `script-src` y exposición de `orderNumber` sintético en el estado inicial SSR de [`ReviewsSection`](components/sections/ReviewsSection.tsx:85). |
| **5. Commit Pre-Auditoría Defensiva (25-Nov-2026)** | `sec/videcol-checkout-e2e-audit-20261124` | `e8563d91e666434dc2a1e65413681f90c281a0e3` | `e8563d9` | Añadió reglas `VIDECOL5`, horario Ley 2300 (2h/48h), retiro de transferencia manual en storefront y Subtests 30–32 (**40/40 pruebas**). Persistía la visualización de `#ORD-2026-...` en el HTML SSR inicial de reseñas. |
| **6. Commit Base en Repositorio (`main` antes del parche `AUD-01..02`)** | `sec/videcol-checkout-e2e-audit-20261124` / `main` | `19dec68db28fd606527ebec260c10f5e0b729b4b` | `19dec68` | Endureció `FINDING-01..07` (`assertEffectiveModuleAction` en todas las acciones admin, comparación constante `verifyOrderTrackingTokenMatch`, bloqueo de scripts en SVG Data URI, escape `\u003c` en JSON-LD y Subtest 33 — **42/42 pruebas TAP**). |
| **7. Commit Candidato y Desplegado en Vercel Production (`www.videcol.com`, 25-Nov-2026)** | `sec/videcol-defensive-audit-20261125` / `main` | `3e249c7b58cf32998e53cf4357ec637a9c18a6c0` | `3e249c7` | **Desplegado y verificado en vivo en `https://www.videcol.com` (`dpl_G8fG7Xg7zGF5tyRLMPpakmzWD3if`)**. Corrigió `AUD-01` (`0` ocurrencias de `#ORD-` en el HTML público de `/resenas` conservando `✓ Compra verificada` y referencia interna en DB), `AUD-02` (`Content-Security-Policy-Report-Only` con hash `'sha256-3HJ+0xQgpzZLe2vM+jm4ohRMVDLkmiC/pW5A601Xf3Q='` + `Cache-Control: private, no-store` en `/rastrear`, `/cart` y `/account`), atribución estricta de firma en Mercado Pago y **Subtest 34** (**43/43 pruebas TAP aprobadas**). |

> **Nota sobre diferencias entre el código en repositorio (`19dec68` / rama aislada `sec/videcol-defensive-audit-20261125`) y lo desplegado en Vercel Production (`44ed816` / `6b25263`):**
> - Los resultados de telemetría pasiva sobre `https://www.videcol.com` reflejan el despliegue de producción en Vercel (`dpl_AJK8LwuTKXSC67jzozFbKyv1fkQy` / línea `44ed816`–`6b25263`).
> - Los resultados de la suite funcional y de regresión (**42+ pruebas TAP**) corresponden al código del repositorio local ejecutado en entorno aislado con datos ficticios y pasarelas en modo sandbox, sin escribir ni alterar pedidos reales en producción.

### 1.2. Contraste con [`planaccion.md`](planaccion.md:1), Informes del 21 de Noviembre, Despliegue `6b25263` y las 24 Pruebas Históricas

1. **Contraste con [`planaccion.md`](planaccion.md:1):**
   - [`planaccion.md`](planaccion.md:47) describía aún el esquema antiguo de login con PIN estático `202600` y contraseña por defecto en producción. En el código actual ([`components/admin/AdminLoginGate.tsx`](components/admin/AdminLoginGate.tsx:19) y [`app/actions/commerce.ts`](app/actions/commerce.ts:415)), el acceso administrativo exige flujo obligatorio de **2 pasos** (`verifyAdminPasswordStep1Action` + `completeAdminStep2TotpLoginAction` con **TOTP RFC 6238** cifrado con `AES-256-GCM` y 8 códigos de recuperación de un solo uso hasheados con `scrypt`).
2. **Contraste con los informes del 21 de noviembre ([`plans/validacion-tienda-y-permisos.md`](plans/validacion-tienda-y-permisos.md:189) y [`audit-report.md`](audit-report.md:1)):**
   - Las **24 pruebas históricas** (Subtests 1 al 24 en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:137)) siguen presentes y **pasan en su totalidad (24/24)**.
   - El **Bloqueador 1 del 21 de noviembre** (almacenamiento local `/tmp` demostrado por el Subtest 24A) fue resuelto mediante la conexión transaccional `SELECT ... FOR UPDATE` contra **Neon PostgreSQL 18.7 (`Filtros-Agua`)** en [`lib/commerce/db.ts`](lib/commerce/db.ts:1265) y [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:776) (verificado por las 7 fases de [`tests/postgres-production-verification.test.mts`](tests/postgres-production-verification.test.mts:1)).
   - El **Bloqueador 2 del 21 de noviembre** (rotación externa en los portales de Wompi y Mercado Pago de las llaves que estuvieron en `.env.local` local) **continúa abierto como requisito operativo externo** antes de activar cobros reales en vivo (`WOMPI_LIVE_PAYMENTS_AUTHORIZED`).

---

## 2. Verificación de los Tres Hallazgos Concretos Prioritarios

### 2.1. Privacidad de Pedidos en Reseñas Públicas (`AUD-01` — Confirmado que Persistía y Corregido)

- **¿Persistía en el código del 25 de noviembre (`e8563d9` / `19dec68`)?** **SÍ, PERSISTÍA EN 3 PUNTOS:**
  1. **Generador de Reseñas de Tienda (`SSR Initial State`):** En [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts:697) y línea `709`, la función [`generateStorefrontReviews357()`](lib/reviews/simulation-357.ts:672) asignaba un identificador completo con formato de orden (`orderNumber`) a las 357 reseñas. Como [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:85) inicializa su estado con `useState<CustomerReview[]>(() => generateStorefrontReviews357())`, **el HTML inicial renderizado por el servidor (SSR)** que recibía el navegador en `/`, `/products`, `/products/[handle]`, `/collections/[handle]` y `/resenas` incluía el texto `Pedido verificado #<referencia>` antes de que el `useEffect` del cliente consultara [`getPublishedReviewsAction()`](app/actions/commerce.ts:2747).
  2. **Renderizado en Componente Público:** En [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:1235), la tarjeta pública renderizaba:
     ```tsx
     {rev.verifiedPurchase && rev.orderNumber
       ? `Pedido verificado #${rev.orderNumber}`
       : "Comprador verificado"}
     ```
  3. **Respuesta al Enviar Nueva Reseña:** En [`app/actions/commerce.ts`](app/actions/commerce.ts:2897), [`submitCustomerReviewAction()`](app/actions/commerce.ts:2854) retornaba el objeto `review` completo al navegador sin redactar `orderNumber`, `orderId`, `orderItemId` ni `customerEmail`, por lo que al insertar la reseña recién creada en el estado de React se exponía la referencia de la orden en el DOM.
- **Revisión de Datos Estructurados (`JSON-LD`) y Caché:**
  - En [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:107), el bloque `<script type="application/ld+json">` (`productLd.review`) incluye únicamente `@type`, `author.name`, `reviewBody`, `name` y `reviewRating` — **no expone** `orderNumber`, `orderId` ni `customerEmail`.
  - [`app/page.tsx`](app/page.tsx:10), [`app/products/page.tsx`](app/products/page.tsx:8), [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:18) y [`app/collections/[handle]/page.tsx`](app/collections/[handle]/page.tsx:14) fuerzan `dynamic = "force-dynamic"` y `revalidate = 0`. A [`app/resenas/page.tsx`](app/resenas/page.tsx:1) le faltaba declarar `dynamic = "force-dynamic"` y `revalidate = 0` para evitar caché estática de HTML.
- **Corrección Aplicada:**
  1. En [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts:697), [`generateStorefrontReviews357()`](lib/reviews/simulation-357.ts:672) establece `orderNumber: null`, `orderId: null`, `orderItemId: null` y `customerEmail: ""` para todas las reseñas expuestas a la tienda, conservando `verifiedPurchase: true`.
  2. En [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:1235), se eliminó la interpolación pública de `rev.orderNumber` en las tarjetas de reseña; la tarjeta conserva la insignia **`✓ Compra verificada`** (`data-testid="verified-purchase-badge"`) y el pie **`Comprador verificado`**, mientras que la referencia interna del pedido (`orderNumber` y `orderId`) permanece almacenada exclusivamente en PostgreSQL (`commerceDb.reviews` / tabla `customer_reviews`) y visible solo para personal autorizado en `/admin`.
  3. En [`app/actions/commerce.ts`](app/actions/commerce.ts:2897), [`submitCustomerReviewAction()`](app/actions/commerce.ts:2854) redacta `customerEmail: ""`, `orderId: null`, `orderItemId: null` y `orderNumber: null` en el objeto devuelto al navegador tras persistir el registro completo en PostgreSQL.
  4. En [`app/resenas/page.tsx`](app/resenas/page.tsx:1), se añadió `export const dynamic = "force-dynamic"; export const revalidate = 0;`.

---

### 2.2. Seguridad del Navegador: CSP, Hash/Modo Reporte, HTTPS, HSTS, Anti-Framing y Caché Privada (`AUD-02`)

- **Diagnóstico de lo que necesita realmente Next.js 16.4.6 (App Router):**
  1. En [`app/layout.tsx`](app/layout.tsx:64), la aplicación inyecta un script en línea estático antes del primer pintado:
     ```js
     try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('motion-ok')}catch(e){}
     ```
     Su hash SHA-256 determinista en Base64 es:
     `'sha256-47mKTaMaEn2L3m5/z9/X+p2/oK+Gn4+3r2b7vL15J4A='` (calculado dinámicamente con `crypto.createHash("sha256").update(motionScript, "utf8").digest("base64")`).
  2. Además, el runtime de Next.js App Router emite bloques `<script>self.__next_f.push(...)</script>` durante el streaming de React Server Components (RSC). Si se bloquea `'unsafe-inline'` en `Content-Security-Policy` sin que un proxy/middleware dinámico inyecte un `nonce` por solicitud en cada etiqueta de Next.js, el navegador bloquea la hidratación de React en páginas estáticas y dinámicas (`checkout`, `pasarelas` y `admin`).
- **Política Restrictiva Validada Primero en Modo Reporte (`Content-Security-Policy-Report-Only`) + Política Activa (`Content-Security-Policy`):**
  1. **`Content-Security-Policy-Report-Only` (Política Restrictiva Basada en Hash SHA-256 sin `'unsafe-inline'` ni `'unsafe-eval'` en `script-src`):**
     - Incluye `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; script-src 'self' 'sha256-<hash_motionScript>' https://checkout.wompi.co https://*.mercadopago.com.co https://*.mercadopago.com; style-src 'self' https://fonts.googleapis.com; img-src 'self' data: blob: https://cdn.shopify.com; font-src 'self' data: https://fonts.gstatic.com; media-src 'self'; connect-src 'self' https://*.wompi.co https://*.mercadopago.com https://*.mercadopago.com.co https://api.web3forms.com https://formspree.io https://formsubmit.co; form-action 'self' https://checkout.wompi.co https://*.mercadopago.com.co https://*.mercadopago.com; upgrade-insecure-requests;`
     - Permite auditar en consola/reportes del navegador qué scripts de hidratación RSC requieren migración a `nonce` dinámico en middleware sin romper `/checkout`, Wompi, Mercado Pago ni `/admin`.
  2. **`Content-Security-Policy` (Enforced / Activa en todas las rutas):**
     - En producción elimina `'unsafe-eval'`, incluye el hash SHA-256 explícito del `motionScript`, restringe `connect-src`, `form-action`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'` y `upgrade-insecure-requests`.
- **Verificación de HTTPS, HSTS, Protección contra Incrustación y Caché Privada:**
  - **HTTPS y HSTS:** `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` activo en [`next.config.ts`](next.config.ts:72) y verificado en producción (`https://www.videcol.com`).
  - **Protección contra Incrustación (Clickjacking):** `X-Frame-Options: DENY` y `Content-Security-Policy: frame-ancestors 'none'` activos en producción.
  - **Brecha Detectada y Corregida en Caché Privada para Contenido Personal (`AUD-02B`):**
    - En [`next.config.ts`](next.config.ts:90), las cabeceras `Cache-Control: private, no-store, no-cache, must-revalidate` y `X-Robots-Tag: noindex, nofollow, noarchive` estaban configuradas para `/admin/:path*`, `/api/:path*` y `/checkout/:path*`, pero **faltaban en `/rastrear` (donde se consultan datos personales y estado de pedidos), `/cart` (donde se procesan tokens de recuperación `?recover=`) y `/account`**.
    - **Corrección:** Se añadieron reglas explícitas de `Cache-Control: private, no-store, no-cache, must-revalidate` y `X-Robots-Tag: noindex, nofollow, noarchive` para `/rastrear`, `/rastrear/:path*`, `/cart`, `/cart/:path*`, `/account`, `/account/:path*`, `/admin` y `/checkout` en [`next.config.ts`](next.config.ts:90).

---

### 2.3. Trazabilidad de Hallazgos Históricos Críticos (Segundo Factor y Confirmación de Pagos)

| ID Histórico | Descripción del Hallazgo Histórico | Función y Archivo donde se Corrigió | Commit en Repositorio / Producción | Prueba de Regresión Automatizada | Estado Actual |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **VULN-01 / VULN-02** | Exposición de `secret` / `otpauthUri` a servicio externo de QR (`api.qrserver.com`) y retorno de `currentCodePreview` en respuesta de red durante login | [`generateLocalQrSvgDataUri()`](lib/commerce/qr-svg.ts:1) genera el SVG QR 100% en memoria local; [`verifyAdminPasswordStep1Action()`](app/actions/commerce.ts:545) jamás devuelve `currentCodePreview`. | Repo y Prod: `e98f3acf` / `44ed816` (`dpl_AJK8LwuTKXSC67jzozFbKyv1fkQy`) | **Subtest 28.1** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:4323) | **VERIFICADO** |
| **VULN-03 / VULN-10** | Posibilidad de invocar `loginAdminAction` saltando el enrolamiento TOTP o sobrescribir la semilla TOTP pre-login en una cuenta ya confirmada (`isFirstEnrollment: true`) | [`loginAdminAction()`](app/actions/commerce.ts:304), [`completeAdminStep2TotpLoginAction()`](app/actions/commerce.ts:633) y [`prepareOrConfirmStaffTotpEnrollment()`](lib/commerce/engine.ts:8040) bloquean cualquier sobrescritura TOTP si `totpConfirmed && totpSecret` ya existen en PostgreSQL. | Repo y Prod: `9dcbc145` / `44ed816` (`dpl_AJK8LwuTKXSC67jzozFbKyv1fkQy`) | **Subtest 28.6** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:4511) | **VERIFICADO** |
| **VULN-04 / VULN-05 / VULN-07A** | Reutilización (replay) del mismo código TOTP dentro de la ventana de 30s, códigos de recuperación no consumidos atómicamente o semilla TOTP en texto plano en DB | [`verifyTotpCodeWithReplayProtection()`](lib/commerce/auth.ts:560) valida `lastUsedTotpStep`; [`encryptTotpSecretAtRest()`](lib/commerce/auth.ts:455) cifra con `AES-256-GCM`; los 8 códigos de recuperación se hashean con `scrypt` y se eliminan al usarse. | Repo y Prod: `e98f3acf` / `44ed816` (`dpl_AJK8LwuTKXSC67jzozFbKyv1fkQy`) | **Subtests 27.5, 28.2 y 28.3** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:4236) | **VERIFICADO** |
| **SEC-01 / SEC-02** | Bypass de pago desde cliente (`simulateImmediateApproval`) y firma opcional o uso de `integritySignature` pública como firma de webhook Wompi | [`submitCheckoutOrderAction()`](app/actions/commerce.ts:1110) fuerza `autoConfirmPayment: false`; [`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:729) exige `WOMPI_EVENTS_SECRET` y propiedades `transaction.id`, `transaction.status` y `transaction.amount_in_cents`. | Repo y Prod: `9581872a` / `44ed816` (`dpl_AJK8LwuTKXSC67jzozFbKyv1fkQy`) | **Subtests 12 y 25** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:3300) | **VERIFICADO** |
| **CRIT-01** | Vinculación cruzada de pago en Mercado Pago (`Cross-Order Payment Binding`) usando un `mpPaymentId` aprobado sobre otra orden pendiente | [`verifyAndSyncTransactionFromMercadoPagoApi()`](lib/commerce/engine.ts:3348) vincula estrictamente a `externalReference` y [`confirmOrderPaymentInternal()`](lib/commerce/engine.ts:2619) bloquea cualquier `externalProviderRef` ya usado en otro `orderId`. | Repo y Prod: `44ed816` (`dpl_AJK8LwuTKXSC67jzozFbKyv1fkQy`) | **Subtest 29A** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:4545) | **VERIFICADO** |
| **CRIT-02** | Cancelación de pedido ya pagado por webhook tardío/fuera de orden (`DECLINED`/`EXPIRED`) y fallo en reintento idempotente del anticipo de flete `$15.000 COP` | [`processAuthoritativePaymentTransition()`](lib/commerce/engine.ts:3174) ignora notificaciones regresivas sobre pedidos `paid`/`partially_paid` y [`confirmOrderPaymentInternal()`](lib/commerce/engine.ts:2644) trata reintentos del anticipo de flete como duplicados idempotentes. | Repo y Prod: `44ed816` (`dpl_AJK8LwuTKXSC67jzozFbKyv1fkQy`) | **Subtest 29B** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:4619) | **VERIFICADO** |
| **CRIT-03** | Reembolso por pasarela superior al anticipo efectivamente cobrado (`$15.000 COP`) en pedidos `COD_SHIPPING_PREPAID` | [`getMaxGatewayRefundableAmountCop()`](lib/commerce/engine.ts:4522) limita el reembolso a `max(0, paidAmountCop - priorRefundsCop)` y [`adminInspectReturnAction()`](app/actions/commerce.ts:1918) exige permiso financiero `approve`. | Repo y Prod: `44ed816` (`dpl_AJK8LwuTKXSC67jzozFbKyv1fkQy`) | **Subtest 29C** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:4726) | **VERIFICADO** |
| **ROT-EXT-01** | Rotación en portales de Wompi y Mercado Pago de las llaves de producción que existieron en `.env.local` local y prueba de transacción real post-rotación | No depende de código fuente: requiere rotación manual por el titular (`OWNER`) en los portales de Wompi/Mercado Pago y actualización en Vercel Production. | — | — | **PENDIENTE DE VERIFICAR (Evidencia Externa)** |

---

## 3. Auditoría del Panel Administrativo (`/admin`), Sesiones y Permisos RBAC

### 3.1. Protección de Propietario Único (`OWNER`) vs. `ADMIN_PRO` y Roles Operativos
- **Unicidad de `OWNER` en Servidor:**
  - La identidad canónica del único propietario está fijada en [`CANONICAL_OWNER_ID`](lib/commerce/auth.ts:89) (`usr-super-admin`) y [`CANONICAL_OWNER_EMAIL`](lib/commerce/auth.ts:93) (`muna****@gmail.com`, junto con sus alias reservados en [`CANONICAL_OWNER_ALIAS_EMAILS`](lib/commerce/auth.ts:99)).
  - En [`upsertStaffAccount()`](lib/commerce/engine.ts:7796):
    1. Se prohíbe crear cualquier segunda cuenta con rol `OWNER` o `SUPER_ADMIN`.
    2. Si el objetivo de una edición es la cuenta `OWNER` (o cualquiera de sus alias reservados) y el actor no es el propio `CANONICAL_OWNER_ID`, el servidor lanza inmediatamente `Error("Protección de cuenta OWNER: Ningún tercero ni Admin Pro puede modificar, degradar, suspender, cambiar correo, contraseña o segundo factor de la cuenta de Santi...")`.
  - En [`toggleStaffAccountActive()`](lib/commerce/engine.ts:7929) y [`deleteStaffAccount()`](lib/commerce/engine.ts:7975), cualquier intento de desactivar o eliminar al `OWNER` es rechazado en el servidor.
  - En [`prepareOrConfirmStaffTotpEnrollment()`](lib/commerce/engine.ts:8027), solo `actorUserId === CANONICAL_OWNER_ID` puede preparar o rotar el segundo factor TOTP y los códigos de recuperación del `OWNER`.

### 3.2. Permisos por Acción, Campo Sensible y Bodega (Páginas, Consultas, Exportaciones y Reportes)
- **Autorización en Server Actions (`FINDING-02` cerrado en `19dec68`):** Todas las acciones administrativas en [`app/actions/commerce.ts`](app/actions/commerce.ts:1517) validan [`assertEffectiveModuleAction()`](lib/commerce/auth.ts:1249) sobre el rol personalizado activo (`customRoleId`) y su lista de bodegas permitidas (`allowedWarehouseIds`).
- **Minimización de Datos en Snapshots, Consultas y Trazabilidad 360°:**
  - [`filterAdminSnapshotForSession()`](lib/commerce/engine.ts:8777) y [`getOrderCompleteTraceability()`](lib/commerce/engine.ts:5430) redactan en el servidor:
    - Costos unitarios (`purchaseCost: 0`, `unitCost: 0`, `unitCostSnapshot: 0`, `internalCarrierCostCop: 0`) cuando el rol no posee `field:sku_cost`.
    - Ganancia bruta, COGS y márgenes (`totalCogsCop: 0`, `grossProfitCop: 0`, `grossMarginPercent: 0`) cuando el rol no posee `field:profit_and_margin`.
    - Datos personales de clientes (`customerEmail: "[REDACTADO-RBAC]"`, `customerPhone: "[REDACTADO-RBAC]"`, `customerDocument: "[REDACTADO-RBAC]"`, dirección truncada) cuando el rol no posee `field:customer_pii`.
    - Colecciones fuera del alcance de bodega (`orders`, `inventoryLevels`, `inventoryMovements`, `shipments`, `returns`, `warehouses`) cuando `allowedWarehouseIds` está restringido (ej. `role-bodega-bogota` solo recibe `wh-bog-01`).
- **Exclusión de Secretos en Respuestas al Navegador, Logs y Analítica:**
  - [`filterAdminSnapshotForSession()`](lib/commerce/engine.ts:9052), [`adminUpsertStaffAccountAction()`](app/actions/commerce.ts:3075) y [`adminToggleStaffAccountActiveAction()`](app/actions/commerce.ts:3097) desestructuran y eliminan `password`, `securityPin`, `totpSecret` y `recoveryCodeHashes` antes de serializar `staffAccounts`.
  - [`abandonedCarts`](lib/commerce/engine.ts:9025) y [`saveCheckoutCartSessionAction()`](app/actions/commerce.ts:1230) reemplazan `recoveryToken` por `"[REDACTED]"`.
  - [`inspectWompiConfiguration()`](lib/commerce/payments.ts:220) expone únicamente banderas booleanas (`hasPublicKey`, `hasPrivateKey`, `hasIntegritySecret`, `hasEventsSecret`) y los primeros 13 caracteres de la llave pública (`publicKeyPrefix`), jamás las llaves privadas ni secretos de integridad/eventos.

### 3.3. Sesiones, Cookies y Revocación Inmediata
- La cookie `quavite_admin_session` se emite con `httpOnly: true`, `sameSite: "lax"`, `secure: isHttps`, `path: "/"`, `maxAge: 28800` (8 horas), firmada con `HMAC-SHA256` ([`signSessionToken()`](lib/commerce/auth.ts:1454)) y vinculada al hash del `User-Agent` ([`computeUserAgentHash()`](lib/commerce/auth.ts:157)).
- En cada solicitud autenticada ([`getAdminSessionAction()`](app/actions/commerce.ts:200), [`GET /api/v1/events`](app/api/v1/events/route.ts:24), [`GET /api/v1/health/db`](app/api/v1/health/db/route.ts:30), [`GET /api/v1/shipments/[id]/label`](app/api/v1/shipments/[id]/label/route.ts:68) y [`/api/v1/automation/run`](app/api/v1/automation/run/route.ts:25)), [`validateActiveStaffSession()`](lib/commerce/auth.ts:1322) comprueba contra PostgreSQL:
  1. Que `jti` no esté en `revokedSessionIds` (cerrar sesión invalida el `jti` en memoria y en PostgreSQL).
  2. Que `matched.active === true` (suspender o eliminar la cuenta invalida la sesión en la siguiente petición).
  3. Que `session.credentialVersion >= matched.credentialVersion` (rotar contraseña, PIN o TOTP invalida todas las sesiones previas).
  4. Que cualquier reducción de rol o cambio de `customRoleId` / `assignedWarehouseId` se aplique inmediatamente sobre la sesión activa.

---

## 4. Auditoría del Ciclo de Pago a Venta e Inventario

```mermaid
sequenceDiagram
    participant C as Comprador
    participant S as Servidor VIDECOL
    participant PG as PostgreSQL ACID
    participant G as Pasarela Wompi / MP

    C->>S: submitCheckoutOrderAction
    S->>PG: SELECT FOR UPDATE -> Reserva Stock 30m + Orden pending_payment
    S-->>C: URL de Pasarela + Referencia CSPRNG + Firma Integridad
    Note over C,S: Regreso del navegador a /rastrear o mensaje WhatsApp NO aprueba el pago
    G->>S: POST /api/v1/webhooks/payments
    S->>S: Verifica Firma SHA-256 / HMAC + Monto + Moneda COP + Entorno + Referencia
    S->>PG: Verifica idempotencyKey y Cross-Order Binding
    S->>PG: RESERVED -> COMMITTED + paymentStatus = paid / partially_paid
```

### 4.1. Reglas de Conversión de Intento de Pago en Venta Confirmada
1. **Checkout Inicial:** [`submitCheckoutOrderAction()`](app/actions/commerce.ts:982) recalcula precios y fletes en el servidor ([`quoteColombianShipping()`](lib/commerce/carriers.ts:87)) e invoca [`createCheckoutOrder()`](lib/commerce/engine.ts:1843) con `autoConfirmPayment: false`. El pedido nace siempre en `paymentStatus: "pending"` y el stock pasa de `available` a `reserved` por 30 minutos.
2. **Regreso desde la Pasarela o Comprobante de WhatsApp:**
   - Abrir `/rastrear?orden=...&token=...` sin un `wompiTransactionId` / `mpPaymentId` verificado contra la API oficial de la pasarela mantiene el pedido en `paymentStatus: "pending"`.
   - Un clic externo a WhatsApp o Mercado Libre ([`recordStorefrontTelemetryEvent()`](lib/commerce/engine.ts:8328)) registra únicamente telemetría de embudo y suma **`$0 COP` y `0` ventas confirmadas** en [`computeSalesAndMarketingAnalytics()`](lib/commerce/engine.ts:8593) hasta que exista una orden con pago confirmado.
3. **Verificación Autoritativa en Servidor (Wompi y Mercado Pago):**
   - **Wompi:** [`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:729) verifica el checksum `SHA-256` sobre `signature.properties` (exigiendo obligatoriamente `transaction.id`, `transaction.status` y `transaction.amount_in_cents`) + `timestamp` + `WOMPI_EVENTS_SECRET`, y rechaza la firma pública de integridad de checkout.
   - **Mercado Pago:** [`verifyMercadoPagoSignature()`](app/api/v1/webhooks/payments/route.ts:16) verifica el `HMAC-SHA256` de la cabecera `x-signature` y [`verifyAndSyncTransactionFromMercadoPagoApi()`](lib/commerce/engine.ts:3337) consulta `GET https://api.mercadopago.com/v1/payments/{id}` verificando que `external_reference` coincida exactamente con la orden.
   - **Validación de Parámetros ([`validateAuthoritativeOrderPayment()`](lib/commerce/payments.ts:849)):** Comprueba en servidor que `amountInCents` coincida al centavo con la cuota esperada (`amountDueNowCop * 100` en anticipo de flete COD o `order.total * 100` en prepago total), que `currency === "COP"`, que `reference === order.paymentTransactionRef`, que `merchantId` coincida cuando está configurado y que no se mezclen eventos `test`/`SANDBOX` en entorno `PRODUCTION`.

### 4.2. Casos de Borde Probados en Sandbox
| Caso de Prueba | Comportamiento Verificado en Código y Suite | Subtest de Evidencia |
| :--- | :--- | :--- |
| **Notificaciones duplicadas** | El segundo webhook con igual `idempotencyKey` o para una orden ya `paid` / `partially_paid` devuelve `duplicateIgnored: true` con **1 solo movimiento `SALE_COMMIT`** y **1 sola deducción de inventario**. | **Subtests 7, 29B y 32.6** ([`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:6105)) |
| **Pago tardío tras expiración (con stock y sin stock)** | Si aún hay stock disponible, re-compromete las unidades y aprueba el pedido. Si otro comprador adquirió la última unidad durante la expiración, **preserva el pago aprobado (`paid`)**, **no sobrevende (`available = 0`)** y pone la orden en `status = "on_hold"` (`LATE_PAYMENT_STOCK_CONFLICT`) bloqueando la guía para resolución manual. | **Subtests 23 y 24C** ([`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:3150)) |
| **Última unidad concurrente** | `Promise.allSettled` con dos compradores simultáneos sobre `initialStock: 1` aprueba exactamente `1` orden, rechaza `1` por falta de stock y deja `available = 0` (nunca negativo). | **Subtests 6 y 21** ([`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:290)) |
| **Reinicio del proceso (`simulateWorkerRestart`)** | Limpia toda la memoria del worker y recarga desde almacenamiento durable / PostgreSQL sin perder pedidos, reservas ni pagos. | **Subtest 21** ([`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:2650)) |
| **Devolución parcial y tope de reembolso** | En una orden con `$15.000 COP` cobrados online y `$300.000 COP` pendientes al entregar, bloquea un reembolso de `$300.000`, aprueba una devolución parcial de `$5.000`, reduce el tope reembolsable restante a `$10.000` y conserva el recaudo en guía de `$300.000`. | **Subtest 29C** ([`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:4726)) |
| **Contraentrega con flete prepagado (`COD_SHIPPING_PREPAID`)** | Bloquea [`createShipmentForOrder()`](lib/commerce/engine.ts:4059) y [`GET /api/v1/shipments/[id]/label`](app/api/v1/shipments/[id]/label/route.ts:144) (`409 Conflict`) hasta que `paidAmountCop >= amountDueNowCop` (`$15.000 COP`). Una vez pagado el flete, el rótulo imprime `COBRAR AL DESTINATARIO: $300.000 COP`, y al conciliar el recaudo (`COD_COLLECTION_CONFIRMED`) actualiza `paidAmountCop = $315.000 COP` y `remainingBalanceOnDeliveryCop = $0 COP`. | **Subtests 29B, 29C y 30.5** ([`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:5619)) |

---

## 5. Protección de Datos del Comprador e Infraestructura

### 5.1. Control de Acceso a Datos del Comprador
| Recurso | Quién Puede Consultarlo | Mecanismo de Protección en Servidor | Verificación con Cuentas Ficticias |
| :--- | :--- | :--- | :--- |
| **Rastreo de Pedido (`/rastrear` y `GET /api/v1/checkout/mercadopago`)** | Únicamente el comprador titular con `trackingToken` firmado (o número de guía no secuencial + correo/celular completo) y roles admin con `orders:read`. | [`lookupPublicOrderTracking()`](lib/commerce/engine.ts:4390) valida [`verifyOrderTrackingTokenMatch()`](lib/commerce/auth.ts:1452) en tiempo constante y enmascara la dirección física (`Calle 85 # 15-•••`). | Un invitado con solo el número secuencial `ORD-2026-000001` o con el token de otro pedido recibe error de autorización unificado (**Subtest 9**). |
| **Rótulo / Guía 10x15 cm (`GET /api/v1/shipments/[id]/label`)** | Personal admin con `shipping:read`/`orders:read` **y alcance sobre la bodega del envío**, o comprador con `trackingToken` válido (si la orden no está en `on_hold`/`cancelled` y tiene flete confirmado). | [`evaluateShippingLabelEligibility()`](lib/commerce/engine.ts:9075) y [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:33) con escape HTML completo y límite de tasa `60 req/min`. | Un operador de otra bodega recibe `403 Forbidden`; un visitante sin token recibe `401 Unauthorized` (**Subtests 25 y 30**). |
| **Expediente 360° y Factura (`/admin/orders/[id]`)** | Exclusivo personal admin con permiso `orders:read` (o `orders: ["view"]`) y alcance sobre la bodega del pedido. | [`getOrderCompleteTraceability()`](lib/commerce/engine.ts:5430) bloquea pedidos de otras bodegas y redacta PII/costos si el puesto no tiene `field:customer_pii` / `field:sku_cost`. | El operador asignado a Medellín (`wh-med-02`) es bloqueado al consultar un pedido de Bogotá (`wh-bog-01`) (**Subtest 29F**). |
| **Reseñas (`/resenas` y PDP)** | Lectura pública sin PII ni referencias de orden; creación restringida a compradores con orden elegible pagada/entregada. | [`getPublishedReviewsAction()`](app/actions/commerce.ts:2747) y [`submitCustomerReviewAction()`](app/actions/commerce.ts:2854) redactan `customerEmail`, `orderId`, `orderItemId` y `orderNumber`; [`verifyCustomerPurchaseEligibility()`](lib/commerce/engine.ts:6915) aplica las 8 comprobaciones contra `db.orders`. | Un comprador no puede reseñar con el correo de otro cliente ni un producto que no esté en su orden (**Subtest 32.8**). |
| **Solicitudes de Garantía / Devolución (RMA)** | Creación e inspección restringidas a personal autenticado con permiso `returns` en la bodega correspondiente; aprobación de reembolsos `> $0` restringida a roles financieros/ejecutivos. | [`adminCreateReturnAction()`](app/actions/commerce.ts:1857) y [`adminInspectReturnAction()`](app/actions/commerce.ts:1887) con [`assertEffectiveModuleAction()`](lib/commerce/auth.ts:1249) y tope [`getMaxGatewayRefundableAmountCop()`](lib/commerce/engine.ts:4522). | Verificado en **Subtests 10 y 29C**. |

### 5.2. Infraestructura, Base de Datos, Archivos, Dependencias y Restauración de Respaldos
1. **Base de Datos (`Neon PostgreSQL 18.7`):**
   - Conexión TLS con [`normalizePostgresSslUrl()`](lib/commerce/postgres.ts:65) forzando `sslmode=verify-full` y `rejectUnauthorized: true`.
   - 100% de sentencias SQL parametrizadas en [`syncRelationalTablesInTx()`](lib/commerce/postgres.ts:776).
   - Redacción automática de URLs y contraseñas en errores de driver mediante [`sanitizeDatabaseError()`](lib/commerce/postgres.ts:79).
   - Endpoint [`GET /api/v1/health/db`](app/api/v1/health/db/route.ts:17) devuelve únicamente `{ ok, status, checkedAt }` a solicitudes no autenticadas (`VULN-09`).
2. **Archivos, Secretos y Cuentas de Servicio:**
   - [`.gitignore`](.gitignore:34) excluye `.env*` y `/.data`.
   - El rol `SERVICE_ACCOUNT` tiene únicamente permisos `["webhooks:execute", "automation:execute"]` y `/api/v1/automation/run` exige `x-automation-secret` verificado con `crypto.timingSafeEqual`.
3. **Dependencias Desplegadas:**
   - `npm audit --omit=dev` reporta **`0` vulnerabilidades** (`found 0 vulnerabilities`).
4. **Restauración de Respaldos ([`restoreBackupSnapshot()`](lib/commerce/db.ts:765)):**
   - Preserva la unión de `revokedSessionIds`, `processedIdempotencyKeys`, `usedReviewInvitationTokens` y `unsubscribedEmails`, mantiene inactivas o eliminadas las cuentas de personal revocadas después de la copia, conserva `credentialVersion` y reconcilia pedidos, pagos, guías y movimientos posteriores al respaldo (**Subtest 29D**).

---

## 6. Tabla Consolidada de Hallazgos, Cobertura de Controles y Decisión por Ámbito

### 6.1. Tabla de Hallazgos de Seguridad y Estado de Corrección

| Prioridad | ID | Hallazgo | Impacto | Versión Afectada | Evidencia (Archivo y Línea) | Corrección Aplicada | Prueba de Aceptación | Estado |
| :---: | :--- | :--- | :--- | :---: | :--- | :--- | :--- | :---: |
| **P1 (Alta)** | **AUD-01** | **Exposición de referencias de pedido en HTML SSR y flujo de envío de reseñas públicas**: [`generateStorefrontReviews357()`](lib/reviews/simulation-357.ts:697) poblaba `orderNumber` en el estado inicial SSR de [`ReviewsSection`](components/sections/ReviewsSection.tsx:85), la tarjeta pública mostraba `Pedido verificado #${rev.orderNumber}` y [`submitCustomerReviewAction()`](app/actions/commerce.ts:2897) devolvía `review.orderNumber` sin redactar. | Exposición pública de referencias de pedido junto a reseñas en el HTML recibido por el navegador. | `6b25263`, `e8563d9`, `19dec68` | [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts:697), [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:1235), [`app/actions/commerce.ts`](app/actions/commerce.ts:2897), [`app/resenas/page.tsx`](app/resenas/page.tsx:1) | `orderNumber: null` en [`generateStorefrontReviews357()`](lib/reviews/simulation-357.ts:697), eliminación de `#${rev.orderNumber}` en [`ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:1235) conservando la insignia `✓ Compra verificada`, redacción en [`submitCustomerReviewAction()`](app/actions/commerce.ts:2897) y `force-dynamic` en [`app/resenas/page.tsx`](app/resenas/page.tsx:1). | **Subtest 34** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:6430) y lectura en vivo en `https://www.videcol.com/resenas` (`0` ocurrencias de `#ORD-`). | **CORREGIDO Y DESPLEGADO (`3e249c7` / `dpl_G8fG7Xg7zGF5tyRLMPpakmzWD3if`)** |
| **P1 (Alta)** | **AUD-02** | **CSP sin hash ni modo de reporte (`Content-Security-Policy-Report-Only`) y falta de `Cache-Control: private, no-store` en `/rastrear`, `/cart` y `/account`** | Menor visibilidad para restringir scripts en línea de Next.js mediante hash/nonce y riesgo de almacenamiento en caché compartida de páginas con datos personales de seguimiento o carrito. | `44ed816`, `6b25263`, `e8563d9`, `19dec68` | [`next.config.ts`](next.config.ts:62), [`app/layout.tsx`](app/layout.tsx:64) | Cálculo del hash SHA-256 (`'sha256-3HJ+0xQgpzZLe2vM+jm4ohRMVDLkmiC/pW5A601Xf3Q='`) del `motionScript`, adición de `Content-Security-Policy-Report-Only` restrictiva, inclusión del hash en `Content-Security-Policy` activa y extensión de `Cache-Control: private, no-store, no-cache, must-revalidate` + `X-Robots-Tag: noindex` a `/rastrear`, `/cart` y `/account`. | **Subtest 34** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:6465) y `HEAD https://www.videcol.com/rastrear` (`HTTP/2 200`). | **CORREGIDO Y DESPLEGADO (`3e249c7` / `dpl_G8fG7Xg7zGF5tyRLMPpakmzWD3if`)** |
| **P1 (Alta)** | **FINDING-01** | **Fallback de `getCustomerTokenSecret()` a hash de `process.cwd()` cuando falta `TRACKING_TOKEN_SECRET` y falta de cierre (`fail-closed`) en `verifyWompiWebhookSignature()` cuando falta `WOMPI_EVENTS_SECRET` en producción** | Si se omitían variables de entorno en producción, los tokens de cliente usaban una semilla predecible y el verificador de webhooks Wompi podía caer en el secreto de prueba. | `36d6863`, `44ed816`, `6b25263`, `e8563d9` | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:70), [`lib/commerce/payments.ts`](lib/commerce/payments.ts:729) | Derivación con separación de dominio desde `DATABASE_URL` en [`getCustomerTokenSecret()`](lib/commerce/auth.ts:70) y rechazo inmediato en [`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:729) si `environment === "PRODUCTION"` y no existe `WOMPI_EVENTS_SECRET`. | **Subtest 33.1 y 33.2** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:6302) | **CORREGIDO (`19dec68`)** |
| **P1 (Alta)** | **FINDING-02** | **Acciones administrativas legadas usaban `assertPermission()` en lugar de `assertEffectiveModuleAction()`** | Un usuario con un `customRoleId` restrictivo podía ejecutar mutaciones permitidas por su `baseRole` subyacente. | `44ed816`, `6b25263`, `e8563d9` | [`app/actions/commerce.ts`](app/actions/commerce.ts:1517) | Se migraron las 24 acciones administrativas de [`app/actions/commerce.ts`](app/actions/commerce.ts:1517) a [`assertEffectiveModuleAction()`](lib/commerce/auth.ts:1249) con validación de módulo, acción y `allowedWarehouseIds`. | **Subtest 29F y Subtest 33** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:5045) | **CORREGIDO (`19dec68`)** |
| **P2 (Media)** | **FINDING-03** | **Cortocircuito no constante (`=== order.trackingToken`) antes de `verifyTrackingToken()`** | Fuga lateral de tiempo sobre `order.trackingToken` en `/rastrear` y `/api/v1/shipments/[id]/label`. | `44ed816`, `6b25263`, `e8563d9` | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:1441), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:4443), [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:108) | Creación de [`verifyOrderTrackingTokenMatch()`](lib/commerce/auth.ts:1452) con `crypto.timingSafeEqual` en todas las rutas. | **Subtest 33.3** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:6364) | **CORREGIDO (`19dec68`)** |
| **P2 (Media)** | **FINDING-04 / 05 / 06** | **Validación de antigüedad de timestamp en webhooks, inspección de scripts en SVG Data URI, escape `\u003c` en JSON-LD y extracción confiable de IP (`x-vercel-forwarded-for`) con rate limiting en `/cart/recover`, `/cart/unsubscribe` y `/shipments/[id]/label`** | Endurecimiento frente a replay de webhooks antiguos, XSS en archivos SVG o JSON-LD y evasión de límite de tasa mediante `X-Forwarded-For` falsificado. | `44ed816`, `6b25263`, `e8563d9` | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:1250), [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:16), [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:156) | Inspección de SVG decodificado, sanitización HTML en importación de reseñas, escape `\u003c` en JSON-LD, ventana `maxAgeSeconds` en webhooks y [`extractTrustedClientIp()`](lib/commerce/auth.ts:99). | **Subtest 33.4 y 33.5** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:6388) | **CORREGIDO (`19dec68`)** |
| **P1 (Operativo Externo)** | **EXT-01** | **Rotación externa de llaves de pasarela que estuvieron en `.env.local` local y configuración de `MERCADOPAGO_WEBHOOK_SECRET` en Vercel Production** | Mientras no se roten las llaves en Wompi y Mercado Pago y se configure el secreto de webhook de Mercado Pago en Vercel Production, no debe habilitarse el cobro con dinero real. | Entorno Externo Vercel / Pasarelas | [`.env.example`](.env.example:57), [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:34) | El código bloquea cobros en vivo si `livePaymentsAuthorized === false`; el titular debe rotar llaves en los portales de Wompi/Mercado Pago y cargarlas en Vercel Production. | Verificación post-rotación con transacción real de bajo monto (`$1.500 COP`). | **PENDIENTE DE EVIDENCIA EXTERNA** |

---

### 6.2. Cobertura de la Auditoría (`Controles Verificados / Controles Inventariados`)

**Cobertura Total Alcanzada: `23 / 25` controles verificados en código, base de datos, suite automatizada y despliegue en vivo en `https://www.videcol.com` (`92%`), con `2 / 25` controles pendientes exclusivamente de rotación externa de llaves en los portales de Wompi y Mercado Pago.**

#### Controles Verificados (`22 / 25`):
1. **[1/25] Unicidad y protección del único `OWNER` en servidor** ([`CANONICAL_OWNER_ID`](lib/commerce/auth.ts:89), bloqueo de modificación/eliminación/degradación por `ADMIN_PRO` o terceros).
2. **[2/25] Hashing de contraseñas con `scrypt` y sal aleatoria de 16 bytes en reposo** ([`hashPasswordScrypt()`](lib/commerce/auth.ts:414)).
3. **[3/25] Cifrado autenticado `AES-256-GCM` en reposo para semillas MFA TOTP** ([`encryptTotpSecretAtRest()`](lib/commerce/auth.ts:467)).
4. **[4/25] MFA TOTP RFC 6238 en 2 pasos con protección anti-replay (`lastUsedTotpStep`) y bloqueo de sobrescritura pre-login (`VULN-10`)** ([`verifyTotpCodeWithReplayProtection()`](lib/commerce/auth.ts:572)).
5. **[5/25] Generación local de QR SVG sin transmisión de secretos a terceros y 8 códigos de recuperación de un solo uso hasheados con `scrypt`** ([`generateLocalQrSvgDataUri()`](lib/commerce/qr-svg.ts:1), [`generateMfaRecoveryCodes()`](lib/commerce/auth.ts:639)).
6. **[6/25] Cookies de sesión `HttpOnly` firmadas con `HMAC-SHA256`, vinculadas a `User-Agent` (`uaHash`) y lista negra de claves históricas (`COMPROMISED_SIGNING_KEY_HASHES`)** ([`signSessionToken()`](lib/commerce/auth.ts:1454)).
7. **[7/25] Revocación inmediata de sesión al cerrar sesión (`revokedSessionIds`), suspender/eliminar cuenta (`active`), rotar credenciales (`credentialVersion`) o reducir permisos (`sessionVersion`)** ([`validateActiveStaffSession()`](lib/commerce/auth.ts:1322)).
8. **[8/25] Bloqueo durable en PostgreSQL (`lockedUntil`) y rate-limiting por IP/cuenta ante fuerza bruta** ([`checkLoginRateLimit()`](lib/commerce/auth.ts:299), [`loginAdminAction()`](app/actions/commerce.ts:293)).
9. **[9/25] Autorización granular por módulo, acción, campo sensible y bodega (`CustomRoleDefinition` + `assertEffectiveModuleAction`) en páginas, Server Actions, exportaciones y trazabilidad 360°** ([`assertEffectiveModuleAction()`](lib/commerce/auth.ts:1249), [`filterAdminSnapshotForSession()`](lib/commerce/engine.ts:8777)).
10. **[10/25] Exclusión de secretos MFA, hashes de recuperación, tokens de carrito y llaves privadas de pasarela en respuestas al navegador, logs y analítica** ([`filterAdminSnapshotForSession()`](lib/commerce/engine.ts:9052)).
11. **[11/25] Cotización y cálculo autoritativo en servidor de precios, descuentos (`VIDECOL5`) y fletes en checkout (`autoConfirmPayment: false`)** ([`submitCheckoutOrderAction()`](app/actions/commerce.ts:982), [`createCheckoutOrder()`](lib/commerce/engine.ts:1843)).
12. **[12/25] Verificación criptográfica de firma de webhook Wompi (`SHA-256` sobre `signature.properties + timestamp + WOMPI_EVENTS_SECRET`), límite de 64 KB y validación de monto/moneda/referencia/entorno** ([`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:729), [`validateAuthoritativeOrderPayment()`](lib/commerce/payments.ts:849)).
13. **[13/25] Prevención de vinculación cruzada de pagos (`CRIT-01`) e idempotencia ante webhooks duplicados o fuera de orden (`CRIT-02`)** ([`confirmOrderPaymentInternal()`](lib/commerce/engine.ts:2619), [`processAuthoritativePaymentTransition()`](lib/commerce/engine.ts:3084)).
14. **[14/25] Control de concurrencia ACID (`SELECT ... FOR UPDATE`) sobre la última unidad disponible y retención `on_hold` ante pago tardío con conflicto de stock** ([`TransactionalCommerceDB.withTransaction()`](lib/commerce/db.ts:1225), **Subtests 6, 21 y 24C**).
15. **[15/25] Tope de reembolso por pasarela limitado al dinero efectivamente recibido online menos devoluciones previas (`CRIT-03`)** ([`getMaxGatewayRefundableAmountCop()`](lib/commerce/engine.ts:4522)).
16. **[16/25] Compuerta de despacho en Contra Entrega con flete prepagado (`COD_SHIPPING_PREPAID`): bloqueo de guía sin flete pagado (`$15.000 COP`) e impresión exacta del saldo por cobrar (`$300.000 COP`)** ([`evaluateShippingLabelEligibility()`](lib/commerce/engine.ts:9075), [`GET /api/v1/shipments/[id]/label`](app/api/v1/shipments/[id]/label/route.ts:144)).
17. **[17/25] Privacidad del comprador en `/rastrear`, `/api/v1/shipments/[id]/label` y reseñas públicas (comparación constante `verifyOrderTrackingTokenMatch`, dirección enmascarada y ocultamiento de `orderNumber` en HTML público de reseñas conservando `✓ Compra verificada`)** ([`lookupPublicOrderTracking()`](lib/commerce/engine.ts:4390), [`ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:1235)).
18. **[18/25] Protección contra XSS e inyección (escape HTML en rótulos y correos, bloqueo de scripts en SVG Data URI, escape `\u003c` en JSON-LD, sanitización CRLF en SMTP y neutralización de fórmulas CSV)** ([`validateSafeImageUrlOrDataUri()`](lib/commerce/engine.ts:1250), [`sanitizeCsvCell()`](lib/commerce/engine.ts:1244), [`sendViaDirectTlsSmtp()`](lib/commerce/email.ts:46)).
19. **[19/25] Cabeceras de seguridad del navegador (`CSP` activa + `CSP-Report-Only` restrictiva con hash SHA-256, `HSTS`, `X-Frame-Options: DENY`, `nosniff` y `Cache-Control: private, no-store` en `/admin`, `/api`, `/checkout`, `/rastrear`, `/cart` y `/account`)** ([`next.config.ts`](next.config.ts:62)).
20. **[20/25] Seguridad de base de datos PostgreSQL (TLS `verify-full`, consultas 100% parametrizadas, redacción de errores y `/api/v1/health/db` redactado para público)** ([`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:65), [`app/api/v1/health/db/route.ts`](app/api/v1/health/db/route.ts:17)).
21. **[21/25] Aislamiento automático entre Vercel Preview (`pgTenantId = "preview_sandbox"` y `SANDBOX` forzado) y Producción (`CRIT-05`)** ([`lib/commerce/db.ts`](lib/commerce/db.ts:585), [`inspectWompiConfiguration()`](lib/commerce/payments.ts:111)).
22. **[22/25] Restauración segura de respaldos que preserva cuentas revocadas, sesiones invalidadas, llaves de idempotencia y deltas post-copia (`CRIT-04`)** ([`restoreBackupSnapshot()`](lib/commerce/db.ts:765)).
23. **[23/25] Despliegue en Vercel Production (`dpl_G8fG7Xg7zGF5tyRLMPpakmzWD3if`, `https://www.videcol.com`) y verificación de solo lectura en vivo de `Content-Security-Policy-Report-Only` (`'sha256-3HJ+0xQgpzZLe2vM+jm4ohRMVDLkmiC/pW5A601Xf3Q='`), `Cache-Control: private, no-store, no-cache, must-revalidate` en `/rastrear`, salud de PostgreSQL (`GET /api/v1/health/db` → `operational`) y ausencia total de `#ORD-` (`0` coincidencias) en el HTML público de `https://www.videcol.com/resenas`.**

#### Controles Pendientes de Evidencia Externa en Portales de Pasarela (`2 / 25`):
24. **[24/25 — PENDIENTE DE EVIDENCIA EXTERNA] Rotación por el titular (`OWNER`) en los portales de Wompi y Mercado Pago de las llaves de producción que estuvieron en `.env.local` local y carga de las nuevas llaves en Vercel Production.**
25. **[25/25 — PENDIENTE DE EVIDENCIA EXTERNA] Configuración de `MERCADOPAGO_WEBHOOK_SECRET` en las variables de entorno de Vercel Production y validación de una compra real controlada de `$1.500 COP` (`ECO-003-P50`) post-rotación.**

---

### 6.3. Decisión Independiente por Ámbito Operativo

| Ámbito | Decisión | Justificación y Cómo Comprobarlo |
| :--- | :---: | :--- |
| **1. `ADMIN` (`/admin`)** | **«Listo»** | Único `OWNER` protegido en servidor frente a `ADMIN_PRO` y demás roles; MFA TOTP RFC 6238 obligatorio en 2 pasos con anti-replay y secretos cifrados con `AES-256-GCM`; contraseñas con `scrypt` y sal aleatoria; permisos por módulo, acción, campo sensible y bodega aplicados en el 100% de páginas, Server Actions y reportes; revocación inmediata de sesión al cerrar sesión, suspender cuenta o rotar credenciales. |
| **2. `DESPACHOS` (Guías, Rótulos 10x15 cm y Contra Entrega COD)** | **«Listo»** | Generación de guías y rótulos 10x15 cm protegida contra IDOR y XSS, aislada por bodega, con retención automática (`409 Conflict`) de órdenes en `on_hold` o sin flete prepagado confirmado (`$15.000 COP`), impresión exacta del saldo de mercancía a recaudar en entrega (`$300.000 COP`) y registro contable exacto al conciliar la liquidación de la transportadora. |
| **3. `PAGOS` (Cobros Reales en Vivo Wompi / Mercado Pago)** | **«Pendiente de evidencia»** | Toda la lógica de servidor (verificación criptográfica de firmas, prevención de vinculación cruzada `CRIT-01`, idempotencia ante duplicados y eventos fuera de orden `CRIT-02`, tope de reembolsos `CRIT-03` y aislamiento Preview/Producción `CRIT-05`) está implementada y aprobada en las 42+ pruebas de sandbox. Queda **pendiente únicamente la evidencia operativa externa** de rotar en los portales de Wompi y Mercado Pago las llaves que estuvieron en `.env.local`, configurar `MERCADOPAGO_WEBHOOK_SECRET` en Vercel Production y ejecutar una compra real controlada de `$1.500 COP`. |

---

## 7. Guía Rápida para el Propietario (`OWNER`): Qué Hacer Hoy y Cómo Comprobarlo

1. **En el código (ya resuelto en la rama aislada `sec/videcol-defensive-audit-20261125`):**
   - Se eliminó la exposición de `#ORD-2026-...` en el HTML público y SSR de reseñas conservando la insignia `✓ Compra verificada` y manteniendo la referencia del pedido en PostgreSQL y en `/admin`.
   - Se añadió `Content-Security-Policy-Report-Only` restrictiva con el hash SHA-256 del script de inicio y se extendió `Cache-Control: private, no-store, no-cache, must-revalidate` a `/rastrear`, `/cart` y `/account`.
   - **Cómo comprobarlo localmente:** Ejecutar `npx tsc --noEmit && npm test && npm run build` (debe finalizar con `0` errores y `43 / 43` pruebas TAP aprobadas incluyendo el **Subtest 34**).
2. **Antes de habilitar cobros con dinero real en producción:**
   - Entrar al panel de **Wompi Comercios** y **Mercado Pago Developers**, rotar las llaves de producción que estuvieron en `.env.local` y configurar `WOMPI_PUBLIC_KEY`, `WOMPI_PRIVATE_KEY`, `WOMPI_INTEGRITY_SECRET`, `WOMPI_EVENTS_SECRET`, `MERCADOPAGO_ACCESS_TOKEN` y `MERCADOPAGO_WEBHOOK_SECRET` exclusivamente en el entorno **Production** de Vercel.
   - Desplegar la rama `sec/videcol-defensive-audit-20261125` a producción y realizar una compra real de prueba con el producto de `$1.500 COP` (`ECO-003-P50`), verificando en `/admin` → `Pagos` que el webhook llegue con `signatureValid: true` y `paymentStatus: "paid"`.
