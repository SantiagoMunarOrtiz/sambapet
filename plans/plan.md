# 🛡️ PLAN MAESTRO DE AUDITORÍA, SEGURIDAD, JERARQUÍA `OWNER` / `ADMIN_PRO`, TOTP, ROLES DINÁMICOS, ANALÍTICA Y HABILITACIÓN — VIDECOL (`plan.md`)

**Fecha de Revisión:** 23 de noviembre de 2026  
**Rama de Trabajo Objetivo:** `feat/videcol-release-readiness-2026` (conservando producción sin cambios no autorizados hasta aprobar cada compuerta en pruebas)  
**Commit Base de Referencia Histórica (Informes 21-Nov):** `7cfc9238`  
**Commit Actual Auditado (`HEAD` / Desplegado en Vercel):** `9a7d222` (`feat(catalog): enforce permanent #1 display priority for Purificador de Grifo VIDECOL across storefront and admin`, precedido por `6a9ce12` y `869f137`)  
**Base de Datos Durable Conectada:** Neon PostgreSQL 18.7 (`Filtros-Agua` / `neondb.public`, 25 tablas relacionales normalizadas + bloqueo transaccional `SELECT ... FOR UPDATE`)

---

## 🧭 1. AUDITORÍA DE LA VERSIÓN ACTUAL (`HEAD: 9a7d222` vs. `7cfc9238`, `planaccion.md` y las 24/26 Pruebas)

### 1.1 Estado General y Contraste con los Informes del 21 de Noviembre
Entre el commit `7cfc9238` (auditado el 21 de noviembre) y el commit actual `9a7d222`, se implementaron la migración a **Neon PostgreSQL 18.7** ([`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:1)), la suite de remediación de segunda pasada ([`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:3157)), el rediseño móvil del Admin ([`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1)), el CRM con teléfono `+57 Colombia` y soft-delete de clientes ([`lib/commerce/engine.ts`](lib/commerce/engine.ts:5223)) y el Centro de Auditoría 100% ([`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:6721)).

Sin embargo, al contrastar el código real en `9a7d222` contra los requisitos de habilitación del **23 de noviembre de 2026**, se identifican **10 hallazgos críticos y operativos** que deben cerrarse en una rama de desarrollo antes de habilitar la apertura general de `/admin` y los cobros reales.

### 1.2 Tabla de Hallazgos de la Auditoría de Código (`HEAD: 9a7d222`)

| ID | Hallazgo en la Versión Actual (`9a7d222`) | Impacto Operativo y de Seguridad | Evidencia Exacta en Código / Pruebas | Corrección Propuesta en este Plan | Criterio de Aceptación Verificable |
| :- | :--- | :--- | :--- | :--- | :--- |
| **H-01** | **PIN fijo compartido (`202600`), contraseña predeterminada (`QuaviteAdmin2026!`) y secreto derivado en `auth.ts`** | Contraseña + PIN fijo constituyen el mismo factor de conocimiento (OWASP MFA). Además, en el commit `869f137` se habilitaron `DEFAULT_DEV_PASS` y `DEFAULT_DEV_PIN` en producción para destrabar el acceso móvil, y `getAdminSessionSecret()` deriva la llave desde `DATABASE_URL` si falta `ADMIN_SESSION_SECRET`. | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:38) (`getAdminSessionSecret`), [`lib/commerce/auth.ts`](lib/commerce/auth.ts:80) (`DEFAULT_DEV_PIN = "202600"`), [`lib/commerce/auth.ts`](lib/commerce/auth.ts:446) (`verifyAdminLoginCredentials`). | 1. Retirar todo PIN fijo o compartido y todo fallback de credenciales por defecto.<br>2. Exigir `ADMIN_SESSION_SECRET` explícito y único.<br>3. Exigir contraseña personal + **TOTP RFC 6238** individual para todas las cuentas (Santi, Cristian, Jennifer y staff), con enrolamiento forzado en el primer inicio de sesión y 8 códigos de recuperación de un solo uso hasheados con `scrypt`. | Ninguna cuenta entra con `202600` ni con contraseñas por defecto. En el primer login solo se permite enrolar y confirmar el autenticador TOTP antes de abrir `/admin`. |
| **H-02** | **Ausencia del rol `ADMIN_PRO` para Cristian y Jennifer y acoplamiento de identidad de `OWNER`** | Hoy existen `OWNER`/`SUPER_ADMIN` y `ADMIN`, pero `ADMIN` no tiene acceso a costos sensibles, configuración de llaves Wompi, gestión de equipo ni auditoría completa, mientras que `CANONICAL_OWNER_ID` apunta a `"usr-super-admin"` con correo `admin@quavite.co` en vez de la identidad verificada de **Santi (`munarsantiago1@gmail.com`)**. | [`lib/commerce/types.ts`](lib/commerce/types.ts:8) (`UserRole`), [`lib/commerce/auth.ts`](lib/commerce/auth.ts:84) (`CANONICAL_OWNER_ID`), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:6461) (`upsertStaffAccount`), [`app/actions/commerce.ts`](app/actions/commerce.ts:207). | 1. Vincular el único `OWNER` a **Santi (`munarsantiago1@gmail.com`, ID estable `usr-owner-santi`)**.<br>2. Crear el rol **`ADMIN_PRO`** asignado a **Cristian (`cristian@gmail.com`)** y **Jennifer (`jennifer@gmail.com`)** con acceso 100% a todas las bodegas, finanzas, ganancias brutas/netas, costos por SKU, márgenes, pasarelas, cobros, reembolsos y gestión de equipo/roles.<br>3. Blindar en servidor que nadie (ni `ADMIN_PRO`, ni cambios masivos, ni roles personalizados) pueda tocar la cuenta de Santi ni crear otro `OWNER`. | Pruebas automatizadas confirman que Cristian y Jennifer ven ganancias, configuran pasarela de prueba y crean roles, pero reciben `403 / Error` al intentar editar, degradar, suspender o revocar a Santi. |
| **H-03** | **Permisos RBAC estáticos en código sin Editor Dinámico de Roles ni control por campo sensible** | Los roles están fijos en `ROLE_PERMISSIONS`. No se pueden crear roles desde cero en la UI (como `"Bodega Bogotá"` o `"Marketing"` sin acceso a costos), ni ocultar columnas derivadas (ej. `ganancia = precio - costo`) cuando se restringe el campo `cost_per_sku`. | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:533) (`ROLE_PERMISSIONS`), [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:95) (`CLIENT_ROLE_PERMISSIONS`). | Construir el **Editor de Roles, Permisos, Campos y Vistas** en `Configuración → Equipo, roles y permisos`: creación desde 0 permisos, duplicación, matriz por pestaña/subpestaña, acciones (`ver`, `crear`, `editar`, `aprobar`, `anular`, `exportar`), campos sensibles (`cost_per_sku`, `margins`, `gross_net_profit`, `customer_pii`), alcance por bodega, vista previa de usuarios afectados, reasignación al archivar y vista `"Mis accesos"`. | Un rol `"Marketing"` ve campañas y conversiones pero recibe `null / [REDACTED]` en costos y márgenes tanto en UI como en API y CSV. `"Bodega Bogotá"` solo opera y exporta pedidos/guías de `wh-bog-01`. |
| **H-04** | **Revocación de sesiones y límites de intentos apoyados parcialmente en memoria / `/tmp` local** | En Vercel Serverless cada instancia tiene su propio `/tmp` efímero. Si Santi revoca una sesión o cambia un rol en la Instancia A, la Instancia B debe enterarse en la siguiente petición desde PostgreSQL. | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:104) (`revokedSessionIds`), [`lib/commerce/auth.ts`](lib/commerce/auth.ts:170) (`getSharedRateLimitFilePath`). | Persistir `revokedSessionJtis`, `sessionVersion` por usuario y los contadores de rate-limit directamente en **PostgreSQL** (`staff_accounts` + `system_kv_store`). En cada acción/página/API/CSV, consultar el estado durable del usuario y su `sessionVersion`. | Un empleado con sesión abierta pierde el acceso o recibe su nuevo rol en la siguiente petición, incluso atendido por otra instancia de servidor (`TMPDIR_B`). |
| **H-05** | **Composición física del `Pack Familiar (Filtro + 2 Cartuchos)` (`KIT-001-FAM`) vs. BOM en `seed.ts`** | La tarjeta y título dicen `"Pack Familiar (Filtro + 2 Cartuchos)"`, pero en `seed.ts` el BOM histórico de `var-fil-001-fam` tenía `quantity: 2` sobre `var-car-001-std` cuando el informe previo mencionaba 3 (1 instalado + 2 adicionales). Además, hoy `deleteCatalogProduct` permite borrar productos sin ventas activas aunque tengan ventas históricas cerradas. | [`lib/commerce/seed.ts`](lib/commerce/seed.ts:155) (`bundleComponents`), [`lib/commerce/db.ts`](lib/commerce/db.ts:218), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:4936) (`deleteCatalogProduct`). | 1. Definir explícitamente en ficha, carrito, checkout, comprobante, lista de alistamiento y Kardex la composición exacta de `KIT-001-FAM`: **1× Purificador `FIL-001-IND` (que incluye 1 cartucho preinstalado en carcasa) + 2× Cartuchos de repuesto adicionales `CAR-001-STD` separados en caja** (o el SKU exacto aprobado por bodega).<br>2. Impedir el borrado físico de cualquier producto o variante que aparezca en cualquier pedido histórico (forzar `ARCHIVED` conservando snapshot de precio y composición). | Ficha, carrito, comprobante, picking list y Kardex muestran exactamente los mismos SKUs y cantidades. Si queda 1 solo filtro o 1 solo cartucho, el pack familiar se marca agotado automáticamente. |
| **H-06** | **Faltan las 4 Gráficas de Ventas, Embudo de Conversión, Canales UTM y Clics WhatsApp / Mercado Libre** | El módulo `6. Reportes` muestra tablas financieras por línea, pero no grafica ventas por día en hora de Bogotá, ni mide el embudo `Vista → Carrito → Inicio de pago → Pedido confirmado`, ni separa clics externos de WhatsApp/Mercado Libre de las ventas reales vinculadas. | [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1287) (`section === "analytics"`), [`components/layout/ShopifyAnalytics.tsx`](components/layout/ShopifyAnalytics.tsx:1). | Implementar en `6. Reportes` las 4 vistas gráficas con zona horaria `America/Bogota`, telemetría de sesión seudónima (sin PII, respetando consentimiento y excluyendo tráfico interno/pruebas) y atribución estricta: un clic en WhatsApp o Mercado Libre suma `1 clic` y `0 ventas` hasta que exista un pedido real vinculado. | Un clic externo registra `0` ventas confirmadas. Un pago duplicado cuenta como `1` sola compra. Los tableros separan `Vendido (confirmado)`, `Cobrado (recaudado)` y `Pendiente de recaudo (COD)`. |
| **H-07** | **Falta separación estricta entre Reseñas Reales Verificadas y las 357 Reseñas de Simulación / Demo** | Las 357 reseñas generadas por `simulation-357.ts` se muestran en la tienda pública como compras verificadas junto con el enlace de Mercado Libre. Una URL de Mercado Libre no valida 357 reseñas propias. | [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts:1), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:6200) (`getPublishedReviewsAndSummary`), [`app/actions/commerce.ts`](app/actions/commerce.ts:1933). | 1. Agregar el campo `reviewOrigin: "VERIFIED_STORE_ORDER" \| "EXTERNAL_MARKETPLACE_IMPORT" \| "DEMO_SIMULATION"` y bandera `includeDemoReviewsInStorefront` (desactivada por defecto al abrir producción real).<br>2. Recalcular promedio y conteo público exclusivamente desde reseñas reales publicadas vinculadas a pedido elegible + comprador + SKU (sin duplicados), identificando cualquier reseña externa por su origen. | Con `includeDemoReviewsInStorefront = false`, la tienda muestra únicamente reseñas reales verificadas contra pedidos pagados/entregados, o `"Sin reseñas verificadas aún"`. |
| **H-08** | **Historial Real de Precio Anterior (`compareAtPrice`) y Claridad Pre-Pago (Art. 50 Estatuto del Consumidor)** | En `db.ts` línea 246 se autogeneraba un `compareAtPrice` (`sellingPrice * 1.18`) para todos los productos. La SIC exige que todo precio "Antes" corresponda a un precio real histórico cobrado por el comercio, y el Art. 50 exige mostrar identidad jurídica, composición, flete, plazo, retracto y desglose COD (`Pagas hoy` vs `Pagas al recibir`). | [`lib/commerce/db.ts`](lib/commerce/db.ts:240), [`app/checkout/page.tsx`](app/checkout/page.tsx:1), [`components/admin/AdminProductsSection.tsx`](components/admin/AdminProductsSection.tsx:1004). | 1. Eliminar la inflación automática `1.18x` en `db.ts` y registrar `priceHistory` en PostgreSQL cada vez que cambia `sellingPrice`, permitiendo mostrar oferta "Antes / Después" solo cuando existe respaldo histórico o promoción documentada.<br>2. Completar en `/checkout` el bloque legal Art. 50 (Razón social/NIT, composición de caja, plazo de entrega, derecho de retracto 5 días hábiles, canal PQR y desglose exacto `Pagas hoy` vs `Pagas al recibir`). | Ningún producto inventa un precio anterior automático sin registro en `priceHistory`. En checkout COD con flete prepagado de `$15.000` y mercancía de `$300.000`, el cliente ve: `Pagas hoy: $15.000 COP` · `Pagas al recibir: $300.000 COP`. |
| **H-09** | **Distinción de Estados Logísticos (Rótulo Impreso vs. Guía Admitida por Transportadora vs. Entregado vs. Giro Liquidado)** | Imprimir el PDF 10×15 cm (`/api/v1/shipments/[id]/label`) no equivale a que la transportadora haya admitido físicamente el paquete ni a que haya girado el recaudo COD al banco. | [`lib/commerce/types.ts`](lib/commerce/types.ts:159) (`ShipmentStatus`), [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:1). | Separar explícitamente en el ciclo del envío y del pedido: `1. Rótulo 10x15 generado` (`LABEL_GENERATED`), `2. Guía admitida por transportadora` (`CARRIER_ACCEPTED`), `3. Entregado al destinatario` (`DELIVERED` / `COD_COLLECTED_BY_CARRIER`), y `4. Giro COD conciliado en banco` (`SETTLED_TO_MERCHANT_BANK`). | El tablero de cierre diario distingue con exactitud: pedidos con rótulo impreso sin admisión, pedidos en tránsito, pedidos entregados con recaudo en manos de la transportadora y dinero ya depositado en banco. |
| **H-10** | **Privacidad CRM y Derecho de Supresión / Anonimización (SIC Habeas Data Ley 1581)** | El botón `🗑 Ocultar en panel` (`archived: true`) resuelve la limpieza visual del CRM, pero no sustituye el trámite legal de **Supresión de Datos Personales o Baja de Campañas (Opt-Out)** ante la SIC, ni permite al cliente consultar su pedido si se da de baja de marketing. | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:5292) (`deleteCustomerRecord`), [`app/api/v1/cart/unsubscribe/route.ts`](app/api/v1/cart/unsubscribe/route.ts:1). | Separar 3 acciones distintas en `5. Clientes`:<br>1. `🔕 Excluir de campañas comerciales (Marketing Opt-Out)` (conserva acceso a sus pedidos).<br>2. `🗄️ Archivar / Ocultar de vista operativa` (`archived: true`).<br>3. `🛡️ Tramitar Solicitud SIC de Supresión / Anonimización PII` (anonimiza PII si no hay obligación fiscal/contractual pendiente, dejando acta en el Audit Log). | Un cliente dado de baja de marketing sigue pudiendo rastrear su pedido en `/rastrear`, pero queda excluido de envíos promocionales y carritos abandonados. |

---

### 1.3 Decisión de Habilitación por Separado (Estado Actual vs. Condición de Apertura)

| Canal / Módulo a Habilitar | Estado en `HEAD: 9a7d222` | ¿Qué se puede habilitar hoy en Entorno de Pruebas? | ¿Qué falta demostrar para habilitar en Producción Real? |
| :--- | :---: | :--- | :--- |
| **1. Panel Administrativo (`/admin`)** | 🟡 **En Pruebas (Pendiente para Producción)** | Navegación móvil/PC, catálogo, inventario, CRM, rótulos 10x15 y auditoría 100%. | Retirar PIN fijo `202600` y claves por defecto; activar **TOTP obligatorio** + códigos de recuperación; activar **`OWNER` único (Santi)** + **`ADMIN_PRO` (Cristian y Jennifer)** + **Editor de Roles** y revocación durable en PostgreSQL (**H-01..H-04**). |
| **2. Wompi en Línea (`$300.000` cobrado / `$0` al entregar)** | 🟡 **Listo en Sandbox** | Flujo completo con llaves `pub_test_` / `prv_test_`, firma SHA-256 de webhook e idempotencia. | Comprobar llaves de producción (`pub_prod_`, `prv_prod_`, `WOMPI_EVENTS_SECRET`, `WOMPI_INTEGRITY_SECRET`) en cuenta real de VIDECOL y verificar conciliación de 1 compra real de prueba. |
| **3. Mercado Pago en Línea (`$300.000` cobrado / `$0` al entregar)** | 🟡 **Listo en Sandbox** | Creación de preferencia y consulta autoritativa `/v1/payments/{id}`. | Configurar `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` de producción de VIDECOL y validar webhook firmado `x-signature` en servidor. |
| **4. Transferencia Bancaria / Nequi (`$300.000` cobrado / `$0` al entregar)** | 🟢 **Habilitable con Conciliación Manual** | Registro de pedido pendiente de verificación; captura de WhatsApp **no** aprueba despacho automáticamente. | Exigir en el servidor que `OWNER` o `ADMIN_PRO` registren el número de comprobante bancario real y aprueben la conciliación antes de permitir pasar a `PACKED / SHIPPED`. |
| **5. Contraentrega con Flete Prepagado (`$15.000` hoy / `$300.000` en guía)** | 🟡 **Listo en Sandbox** | Cobro de `$15.000` (`1.500.000` centavos) por Wompi y cálculo de saldo `$300.000` en rótulo 10×15 cm. | Aprobar pasarela para el anticipo de `$15.000` y confirmar con la transportadora seleccionada la recepción del saldo exacto de `$300.000 COP`. |
| **6. Contraentrega Completa (`$0` hoy / `$315.000` en guía)** | 🟢 **Cercano a Habilitación** | Confirmación telefónica/WhatsApp obligatoria, rótulo con recaudo `$315.000` y liquidación posterior. | Validar con el operador de bodega y transportadora (Servientrega / Coordinadora / Envía / Inter Rapidísimo) la admisión física de la primera guía COD y su ciclo de giro. |

---

## 👑 2. JERARQUÍA DEL ADMIN: `OWNER` ÚNICO (SANTI) Y `ADMIN_PRO` (CRISTIAN Y JENNIFER)

### 2.1 Matriz Oficial de Propiedad y Administradores Designados

| Nivel Jerárquico | Rol Interno (`UserRole`) | Identidad Designada | ID Canónico Estable | Alcance y Reglas de Protección en el Servidor |
| :--- | :--- | :--- | :--- | :--- |
| **Super Admin (Propietario Único)** | `OWNER` | **Santi** · `munarsantiago1@gmail.com` | `usr-owner-santi` (`CANONICAL_OWNER_ID`) | **Titular único e inmutable.** Acceso total a todas las vistas, bodegas, finanzas, secretos y configuración. **Solo Santi** puede modificar su propio correo, contraseña, TOTP o códigos de recuperación, y puede administrar, degradar o revocar a cualquier otra cuenta (incluidos `ADMIN_PRO`). |
| **Admin Pro** | `ADMIN_PRO` | **Cristian** · `cristian@gmail.com` | `usr-adminpro-cristian` | **Paridad 100% de negocio y finanzas con Santi:** acceso a todas las bodegas, ganancias brutas y netas, costos por SKU, márgenes, gastos, comisiones, campañas, saldos, configuración de pasarelas, autorización de cobros, reembolsos y creación/edición de empleados y roles. **Única restricción:** el servidor bloquea cualquier intento de tocar la cuenta de Santi o crear otro `OWNER`. |
| **Admin Pro** | `ADMIN_PRO` | **Jennifer** · `jennifer@gmail.com` | `usr-adminpro-jennifer` | **Exactamente la misma autoridad y alcance que Cristian**, con cuenta propia (`jennifer@gmail.com`), contraseña propia, autenticador TOTP individual, códigos de recuperación propios y trazabilidad separada en `8. Auditoría 100%`. |
| **Administrador Operativo Existente** | `ADMIN` | Personal administrativo previo | `usr-admin-*` | Conserva sus permisos operativos previos durante la migración. No recibe `ADMIN_PRO` automáticamente salvo asignación explícita a una identidad verificada por `OWNER` o `ADMIN_PRO`. |
| **Puestos Personalizados Dinámicos** | `CUSTOM_ROLE` (`customRoleId`) | Personal asignado por `OWNER` o `ADMIN_PRO` | `usr-staff-*` | Permisos definidos sin tocar código desde `Configuración → Equipo, roles y permisos` por módulo, subpestaña, acción, campo sensible y bodega. |

### 2.2 Reglas Inmutables de Servidor para Proteger a Santi (`OWNER`)
En [`lib/commerce/auth.ts`](lib/commerce/auth.ts:638) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts:6448):
1. **Inmutabilidad de `CANONICAL_OWNER_ID` (`usr-owner-santi` · `munarsantiago1@gmail.com`):**
   - Ninguna acción individual ni masiva ejecutada por un actor cuyo `session.userId !== CANONICAL_OWNER_ID` puede:
     - Revocar, suspender (`active: false`), eliminar o archivar la cuenta de Santi.
     - Cambiar el rol `OWNER` de Santi a otro rol.
     - Modificar el correo (`munarsantiago1@gmail.com`), contraseña, secreto TOTP, códigos de recuperación o `sessionVersion` de Santi.
     - Asignar el rol `OWNER` o `SUPER_ADMIN` a cualquier otra cuenta (ni siquiera a través del Editor de Roles o importaciones JSON/SQL).
   - Escribir `munarsantiago1@gmail.com` en el formulario público de distribuidores (`B2BSection.tsx`), checkout o reseñas **jamás** concede privilegios administrativos ni altera `db.staffAccounts`.
2. **Paridad Ejecutiva `isExecutiveAdmin(session)` (`OWNER` + `ADMIN_PRO`):**
   - Todas las funciones del servidor que antes usaban `assertOwnerPermission` para operaciones del negocio (ver/exportar ganancias brutas y netas, ver costos por SKU y márgenes, configurar llaves de Wompi/Mercado Pago con valores privados enmascarados, autorizar cobros en vivo, aprobar reembolsos, gestionar cuentas de personal y crear/editar roles personalizados) usarán el nuevo guardián **`assertExecutiveAdminPermission(session, actionLabel)`**, que autoriza tanto a **Santi (`OWNER`)** como a **Cristian (`ADMIN_PRO`)** y **Jennifer (`ADMIN_PRO`)**.
   - El guardián **`assertStrictCanonicalOwner(session)`** queda reservado única y exclusivamente para modificar la propia cuenta `usr-owner-santi` o revocar/modificar cuentas `ADMIN_PRO` cuando se requiera arbitraje del titular. (Cristian y Jennifer pueden gestionar a todo el equipo y roles personalizados; además, Santi puede revocar a cualquier usuario, incluidos Cristian y Jennifer).

---

## 🧩 3. EDITOR DINÁMICO DE ROLES, PERMISOS, CAMPOS SENSIBLES Y VISTAS

### 3.1 Arquitectura del Modelo de Roles Personalizados (`CustomRoleDefinition`)
En [`lib/commerce/types.ts`](lib/commerce/types.ts:1) y en la nueva tabla relacional `custom_roles` de PostgreSQL:

```ts
export type ModuleId =
  | "dashboard"
  | "products"
  | "inventory"
  | "orders"
  | "shipping"
  | "returns"
  | "customers"
  | "reviews"
  | "abandoned_carts"
  | "analytics"
  | "settings"
  | "payments"
  | "warehouses"
  | "purchasing"
  | "discounts"
  | "audit";

export type ActionPermission =
  | "view"      // Ver módulo / listado
  | "create"    // Crear registros
  | "edit"      // Editar registros
  | "approve"   // Aprobar pagos, conciliaciones, reembolsos o despachos COD
  | "void"      // Anular / cancelar / archivar
  | "export";   // Descargar CSV / reportes

export type SensitiveFieldPermission =
  | "field:sku_cost"          // Costo unitario por SKU y valorización al costo
  | "field:profit_and_margin" // Ganancia bruta/neta, COGS, margen % y columnas derivadas
  | "field:marketing_spend"   // Costos de campañas, comisiones de pasarela y CAC
  | "field:customer_pii"      // Teléfono completo, dirección exacta, documento CC/NIT y correo
  | "field:payment_secrets";  // Gestión de llaves enmascaradas de pasarela

export interface CustomRoleDefinition {
  id: string; // ej. "role-bodega-bogota", "role-marketing"
  name: string;
  description: string;
  isSystemReserved: boolean; // true para OWNER y ADMIN_PRO
  archived: boolean;
  modulePermissions: Partial<Record<ModuleId, ActionPermission[]>>;
  sensitiveFields: SensitiveFieldPermission[];
  allowedWarehouseIds: string[]; // [] = todas las bodegas autorizadas, o ["wh-bog-01"]
  createdAt: string;
  updatedAt: string;
  updatedByEmail: string;
}
```

### 3.2 Funcionalidades en `Configuración → Equipo, roles y permisos`
1. **Crear Rol desde Cero o Duplicar Existente:**
   - Todo rol nuevo inicia con **0 permisos** (`modulePermissions: {}`, `sensitiveFields: []`).
   - Permite elegir qué pestañas y subpestañas están habilitadas, marcar casillas por acción (`Ver`, `Crear`, `Editar`, `Aprobar`, `Anular`, `Exportar`), habilitar o bloquear campos sensibles y restringir el alcance a una o varias bodegas (`wh-bog-01`, `wh-med-02`, etc.).
2. **Vista Previa de Impacto Antes de Guardar:**
   - Muestra qué empleados tienen asignado ese puesto y una matriz visual de **"Permisos Efectivos Resultantes"** antes de confirmar el guardado.
3. **Archivado Seguro con Reasignación de Personal:**
   - Si un rol tiene empleados activos, al archivarlo el sistema solicita reasignar a esos empleados a otro rol válido en la misma transacción.
4. **Vista `"Mis accesos"` para Cada Empleado:**
   - En la barra superior del Admin, cada usuario autenticado tiene el botón **`🔑 Mis accesos`**, que despliega su rol actual, las vistas/acciones que tiene habilitadas, los campos visibles y las bodegas asignadas.
5. **Filtrado Server-Side de Campos Sensibles y Columnas Derivadas:**
   - Si un puesto (ej. `"Marketing"` o `"Responsable de Inventario sin costo"`) **no** tiene `field:sku_cost` ni `field:profit_and_margin`, el servidor redacta (`null` / oculta) en el snapshot, en las respuestas de Server Actions, en las gráficas y en las exportaciones CSV:
     - `purchaseCost`, `unitCost`, `unitCostSnapshot`
     - `profitMarginPercent`, `grossProfitCop`, `cogsCop`, `netProfitCop`
     - Cualquier columna derivada que permita despejar el costo restando la ganancia del precio de venta.

---

## 🔐 4. VERIFICACIÓN EN DOS PASOS (TOTP OBLIGATORIO + CÓDIGOS DE RECUPERACIÓN + REVOCACIÓN EN POSTGRESQL)

```mermaid
sequenceDiagram
    participant U as Usuario Admin (Santi / Cristian / Jennifer / Staff)
    participant G as AdminLoginGate (/admin)
    participant S as Server Auth & Engine (Node.js)
    participant PG as Neon PostgreSQL (Filtros-Agua)

    U->>G: 1. Ingresa Correo + Contraseña Personal
    G->>S: loginAdminStep1Action(email, password)
    S->>PG: Verifica hash scrypt + estado activo + rate limit en DB
    alt Primer ingreso (TOTP aún no confirmado)
        S-->>G: Estado: ENROLL_TOTP_REQUIRED + QR/Secret Base32
        U->>G: Escanea en Google Authenticator / Authy e ingresa código de 6 dígitos
        G->>S: confirmTotpEnrollmentAction(code)
        S->>PG: Guarda totpSecret cifrado + 8 códigos de recuperación (hash scrypt)
        S-->>G: Muestra los 8 códigos de recuperación de un solo uso y abre /admin
    else TOTP ya configurado
        S-->>G: Solicita código temporal TOTP (6 dígitos) o código de recuperación
        U->>G: Ingresa código TOTP actual
        G->>S: verifyTotpLoginStep2Action(code)
        S->>PG: Valida ventana RFC 6238 + antireplay del último código usado
        S-->>G: Emite cookie HttpOnly + Secure + SameSite=Lax con sessionVersion
    end
```

1. **Retiro Total de PIN Fijo (`202600`) y Credenciales Predeterminadas:**
   - Se eliminan `DEFAULT_DEV_PIN = "202600"` y cualquier aceptación de PIN estático en [`lib/commerce/auth.ts`](lib/commerce/auth.ts:80).
2. **Enrolamiento TOTP en el Primer Acceso:**
   - Al entrar por primera vez con contraseña válida, el usuario queda en estado restringido `TOTP_ENROLLMENT_PENDING` que solo permite configurar su aplicación autenticadora (QR + clave Base32 RFC 6238) y confirmar un código válido antes de cargar cualquier dato del panel.
3. **Códigos de Recuperación Personales de Un Solo Uso:**
   - Al confirmar el TOTP, se generan **8 códigos de recuperación** (ej. `VIDE-8492-K9P1`), se muestran una única vez al usuario y se almacenan en PostgreSQL únicamente como hashes `scrypt`. Cada código usado se invalida inmediatamente.
4. **Verificación Reciente (`Step-Up Re-Auth`) para Acciones Críticas:**
   - Para cambiar el segundo factor (TOTP), modificar permisos/roles o actualizar credenciales de pasarelas de pago (Wompi / Mercado Pago), el servidor exige un código TOTP verificado en los últimos 5 minutos y lo registra en `8. Auditoría 100%` sin guardar jamás el secreto ni el código en texto plano.
5. **Revocación Instantánea Cross-Instance:**
   - Cada `StaffAccount` en PostgreSQL tendrá un contador entero `sessionVersion` (además de la tabla `revoked_sessions` en PostgreSQL). Cuando Santi o un `ADMIN_PRO` desactiva una cuenta, cambia su rol o revoca su sesión, `sessionVersion` se incrementa en PostgreSQL. En la siguiente petición a cualquier instancia de Vercel, `validateActiveStaffSession` compara el `sessionVersion` del token contra PostgreSQL y corta o actualiza el acceso de inmediato.

---

## 📈 5. GRÁFICAS DE VENTAS, EMBUDO WEB Y ATRIBUCIÓN DE MARKETING (`6. Reportes`)

Se añadirán en `6. Reportes` ([`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1287)) las **4 Vistas Analíticas** calculadas en zona horaria **`America/Bogota` (`UTC-05:00`)**:

| Vista Gráfica | Qué Muestra Exactamente | Reglas de Contabilización y Privacidad |
| :--- | :--- | :--- |
| **1. Ventas por Día** | Serie diaria (7 días, 30 días y rango exacto `Desde — Hasta` en hora de Bogotá) con: Pedidos confirmados, Unidades vendidas, Ventas en COP, Costos (`COGS`) y Rentabilidad Bruta/Neta. | Visible completa para `OWNER` y `ADMIN_PRO`. Para roles personalizados sin permiso de costos/márgenes, el servidor oculta las series de costo y rentabilidad. |
| **2. Embudo de la Tienda** | 4 etapas medidas por sesión seudónima (`sessionIdHash`):<br>`1. Vista de producto` → `2. Adición al carrito` → `3. Inicio de pago (Checkout)` → `4. Pedido confirmado`. | Muestra conteo de sesiones únicas medidas en el periodo y `%` de paso entre etapas. Conversión web = `sesiones con >= 1 pedido web confirmado / sesiones medidas del periodo`. |
| **3. Canales y Campañas** | Visitas y pedidos atribuibles por `utm_source`, `utm_medium`, `utm_campaign`, filtro por producto y tipo de dispositivo (`Móvil`, `Tablet`, `Escritorio`). | Los pedidos sin parámetros UTM válidos se contabilizan explícitamente bajo **`"Sin atribución"`**. |
| **4. WhatsApp y Mercado Libre** | Conteo de clics en el botón de WhatsApp y en el botón de Mercado Libre desglosado por producto de origen (`Purificador de Grifo VIDECOL`, `Cartucho Aragon`, etc.). | **Regla estricta:** Un clic externo por sí solo registra **`0 ventas`**. Una venta por WhatsApp solo se atribuye cuando existe un pedido real vinculado en `db.orders`. Una venta externa de Mercado Libre solo se registra si cuenta con confirmación trazable vinculada. |

- **Separación Financiera Estricta en todos los Tableros:**
  1. **`Ventas Confirmadas`:** Pedidos con pago en línea aprobado o COD confirmado para despacho.
  2. **`Dinero Cobrado (Recaudado)`:** Pagos en línea aprobados + anticipos de flete COD aprobados + giros COD ya recaudados/liquidados.
  3. **`Contraentrega Pendiente de Recaudo`:** Saldo por cobrar en puerta en pedidos COD confirmados o en tránsito.
- **Protección de Datos en Analítica (Sin PII):**
  - Los eventos de navegación excluyen correos, teléfonos, nombres, direcciones, datos de pago, tráfico del panel `/admin` y pedidos marcados como `isTestData`. Si un periodo no tiene eventos registrados, muestra `"Medición activa desde [fecha]"` o `"Sin datos en este periodo"`.

---

## 🛠️ 6. REORDENAMIENTO DE LAS 8 FASES Y EXPERIENCIA DEL COMPRADOR (ART. 50 & SIC)

Siguiendo la sección 4 y 5 de la revisión del 23 de noviembre, las 8 fases de [`planaccion.md`](planaccion.md) se reordenan con las siguientes condiciones de aceptación:

1. **Prioridad 0 (Bloqueante antes de abrir `/admin` y ventas):**
   - **Jerarquía `OWNER` (Santi) + `ADMIN_PRO` (Cristian y Jennifer) + Editor de Roles + TOTP obligatorio + Revocación en PostgreSQL.**
   - **Fase 4 (Variantes y Packs):** Confirmar y fijar la composición del `Pack Familiar (Filtro + 2 Cartuchos)` (`KIT-001-FAM`), archivar variantes con ventas históricas y garantizar que con 1 sola pieza crítica disponible la tienda solo ofrezca los packs armables.
   - **Fase 5A (Alertas Críticas al Dueño):** Alertas inmediatas ante cambios de permisos, rotación de llaves, diferencias de dinero en pagos y fallos de notificación.
   - **Fase 7 (Rango Exacto de Fechas en Hora de Bogotá):** Selector `Desde — Hasta` (`America/Bogota`, corte a medianoche `00:00:00` – `23:59:59.999 -05:00`) donde tabla y CSV devuelven exactamente los mismos pedidos y totales.
   - **Fase 8A (Canal de Despacho y Facturación Verificados):** Documentar cobertura, admisión de guía, seguimiento y recaudo por transportadora activa, y registrar el canal de facturación electrónica DIAN aplicable (solución gratuita DIAN, Alegra/Siigo o proveedor autorizado).
   - **Transparencia al Comprador (Art. 50 Estatuto del Consumidor, Reseñas y SIC):**
     - Separar reseñas reales verificadas de datos demo (`includeDemoReviewsInStorefront`).
     - Respaldar `compareAtPrice` con historial real de precios.
     - Mostrar en ficha y `/checkout`: identificación del vendedor, composición exacta de la caja, compatibilidad de grifo, unidades por empaque (pieza, paquete o caja), flete, total, plazo de entrega, garantía, derecho de retracto, canal de PQR/supresión SIC y desglose destacado **`Pagas hoy` vs. `Pagas al recibir`** en Contraentrega.
2. **Primera Mejora Operativa tras aprobar pagos y stock:**
   - **Fase 2 (`+ Crear Pedido Manual / Venta por WhatsApp o Nequi`):** Usa el mismo servicio transaccional `createCheckoutOrder`, registrando canal de venta (`WHATSAPP`, `PHONE`, `ADMIN_MANUAL`), medio de pago y bodega, reservando stock una sola vez y exigiendo conciliación del abono antes de despachar.
3. **Mejoras Posteriores al Cierre de Controles Críticos:**
   - **Fase 6 (Fotos en CDN):** Subida validada desde celular con compresión `.webp`, retiro de metadatos EXIF privados y preservación de imágenes existentes.
   - **Fase 1 (Revertir desde Auditoría):** Limitado a campos reversibles de producto, cupón y precio con detección de ediciones posteriores, evento compensatorio e idempotencia ante doble clic.
   - **Fase 3 (Embudo y Notas del CRM)** y **Fase 5B (Alertas Comerciales de Rebajas > 25%)**.

---

## 🧪 7. MATRIZ DE PRUEBAS DE ACEPTACIÓN ($300.000 + $15.000 COP) E IMPACTO EN LAS 24 PRUEBAS

### 7.1 Caso de Prueba Estándar en COP ($300.000 Mercancía + $15.000 Flete Cotizado)
Regla comercial verificada en el motor: en los 3 medios de pago en línea, el comercio asume el envío cara al cliente (`shippingCostCop = $0` cobrado al comprador, conservando el costo interno de `$15.000` para cálculo de margen neto).

| Modalidad de Pago | Se Cobra Antes de Entregar | Se Recauda al Entregar (En Guía 10×15) | Evidencia Automática en Servidor y Base de Datos |
| :--- | :---: | :---: | :--- |
| **1. Wompi en línea** | **`$300.000 COP`** (`30.000.000` centavos) | **`$0 COP`** | Transacción `APPROVED` firmada por Wompi en ambiente correspondiente; rótulo indica `RECAUDO CONTRA ENTREGA: $0 COP (PAGADO EN LÍNEA)`. |
| **2. Mercado Pago en línea** | **`$300.000 COP`** | **`$0 COP`** | Pago confirmado vía API `/v1/payments/{id}` para el comercio con importe `$300.000 COP`; rótulo con saldo `$0 COP`. |
| **3. Transferencia en línea (Nequi / Bancolombia)** | **`$300.000 COP`** | **`$0 COP`** | Si solo hay captura de WhatsApp, el pedido permanece en `PENDING_VERIFICATION` y bloquea despacho. Al conciliar el abono bancario con referencia y responsable (`OWNER` / `ADMIN_PRO`), habilita despacho con saldo `$0 COP` en guía. |
| **4. Contraentrega con flete prepagado** | **`$15.000 COP`** (`1.500.000` centavos vía Wompi) | **`$300.000 COP`** | Anticipo de `$15.000` aprobado en Wompi; la guía de envío y el rótulo 10×15 cm imprimen exactamente **`VALOR A RECAUDAR EN ENTREGA: $300.000 COP`**. |
| **5. Contraentrega completa** | **`$0 COP`** | **`$315.000 COP`** | Pedido confirmado para despacho (`CONFIRMED_PHONE` / `CONFIRMED_WHATSAPP`); la guía 10×15 cm imprime **`VALOR A RECAUDAR EN ENTREGA: $315.000 COP`**, registrando por separado entrega y giro posterior de la transportadora. |

### 7.2 Documentación de Cuáles de las 24 Pruebas Existentes Cambian por la Nueva Regla de `ADMIN_PRO`
En [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1):
- **Pruebas 1 a 18, 20, 21 y 23:** **Se mantienen 100% compatibles** (validan SKU único, ecuación contable de stock, traslados, órdenes de compra, BOM de packs, concurrencia por la última unidad, idempotencia de webhooks duplicados, expiración de reservas, rastreo firmado, RMA, Wompi, carritos abandonados, ciclo de alistamiento, aislamiento sandbox/producción, COD, líneas de negocio mixtas, persistencia multi-instancia y los 5 modos de checkout de `$300.000 + $15.000`).
- **Pruebas que se actualizan y amplían por la nueva regla de `OWNER` (Santi) + `ADMIN_PRO` (Cristian y Jennifer) + TOTP Obligatorio:**
  1. **Prueba 19 (`Staff RBAC Account Management`):**
     - *Antes:* Probaba que solo `SUPER_ADMIN` podía crear cuentas de staff.
     - *Ahora:* Verifica que tanto **Santi (`OWNER`)** como **Cristian (`ADMIN_PRO`)** y **Jennifer (`ADMIN_PRO`)** pueden crear/gestionar cuentas de empleados y roles personalizados, mientras que `ADMIN` operativo y los demás roles siguen bloqueados.
  2. **Prueba 22 (`Canonical OWNER Uniqueness & Server-Boundary Matrix`):**
     - *Antes:* Evaluaba una matriz de 9 actores donde solo el `OWNER` veía costos financieros, pasarelas, equipo y auditoría.
     - *Ahora:* Se amplía la matriz para incluir **`ADMIN_PRO` (Cristian y Jennifer)** y **Roles Personalizados (`Bodega Bogotá`, `Marketing`)**:
       - Acredita que **Cristian (`ADMIN_PRO`)** y **Jennifer (`ADMIN_PRO`)** acceden a ganancias, costos, márgenes, pasarelas de prueba y creación de roles.
       - Acredita que **ni Cristian ni Jennifer (ni ningún otro actor)** pueden revocar, suspender, eliminar, degradar, cambiar correo/contraseña/TOTP o quitarle el control a **Santi (`munarsantiago1@gmail.com`)**, ni crear un segundo `OWNER`.
       - Acredita que **`Bodega Bogotá`** solo ve y exporta pedidos, etiquetas y CSV de Bogotá (`wh-bog-01`), y que **`Marketing`** ve campañas y conversiones sin recibir costos ni columnas derivadas de ganancia.
  3. **Prueba 24 (`Release Criteria Verification: Two Independent OS Processes & RFC 6238 TOTP MFA`):**
     - *Antes:* Permitía fallback a PIN fijo si la cuenta no tenía `totpSecret`.
     - *Ahora:* Verifica que el PIN fijo `202600` es rechazado para todas las cuentas, exige enrolamiento/verificación **TOTP RFC 6238** o código de recuperación de un solo uso para Santi, Cristian, Jennifer y el equipo, y comprueba que al revocar o cambiar el rol de una sesión en el Proceso A, el Proceso B bloquea o actualiza al usuario en la siguiente solicitud leyendo desde PostgreSQL.

---

## 🗺️ 8. HOJA DE RUTA DE IMPLEMENTACIÓN (PASO A PASO EN CÓDIGO)

1. **Paso 1 — Modelo de Datos y Migración PostgreSQL (`lib/commerce/types.ts`, `lib/commerce/postgres.ts`, `lib/commerce/seed.ts`):**
   - Añadir `ADMIN_PRO` y `CUSTOM_ROLE` a `UserRole`.
   - Configurar a **Santi (`munarsantiago1@gmail.com`, `usr-owner-santi`)** como único `OWNER` canónico, y sembrar las cuentas verificadas de **Cristian (`cristian@gmail.com`, `ADMIN_PRO`)** y **Jennifer (`jennifer@gmail.com`, `ADMIN_PRO`)**.
   - Añadir tablas/estructuras `customRoles`, `revokedSessionJtis`, `sessionVersion`, `totpEnrolled`, `recoveryCodeHashes`, `analyticsEvents` (embudo y clics WhatsApp/Mercado Libre), `priceHistory` y `reviewOrigin`.
2. **Paso 2 — Autenticación TOTP Obligatoria, Recuperación y Guardas `OWNER` vs `ADMIN_PRO` (`lib/commerce/auth.ts`, `components/admin/AdminLoginGate.tsx`):**
   - Eliminar PIN fijo `202600` y contraseñas predeterminadas.
   - Implementar flujo de primer acceso para enrolar TOTP + generación de 8 códigos de recuperación de un solo uso + step-up re-auth.
   - Implementar `assertStrictCanonicalOwner` (protección exclusiva de Santi) y `assertExecutiveAdminPermission` (facultades compartidas por Santi, Cristian y Jennifer).
3. **Paso 3 — Editor Dinámico de Roles, Permisos, Campos Sensibles y `"Mis accesos"` (`lib/commerce/engine.ts`, `app/actions/commerce.ts`, `components/admin/EnterpriseAdminClient.tsx`):**
   - Implementar CRUD de roles personalizados (0 permisos por defecto, duplicar, editar, archivar con reasignación, vista previa de permisos efectivos y modal `"Mis accesos"`).
   - Aplicar filtrado de campos sensibles (`field:sku_cost`, `field:profit_and_margin`, `field:customer_pii`) y alcance de bodega en páginas, Server Actions, API, etiquetas 10×15 y exportaciones CSV.
4. **Paso 4 — Gráficas de Ventas, Embudo Web, Canales UTM y Clics WhatsApp / Mercado Libre (`components/admin/EnterpriseAdminClient.tsx`, `lib/commerce/engine.ts`):**
   - Construir las 4 vistas gráficas en `6. Reportes` con hora de Bogotá (`America/Bogota`), separación de `Vendido / Cobrado / Pendiente COD`, y atribución de clics externos (`0 ventas` si no hay pedido vinculado).
5. **Paso 5 — Composición de Packs, Claridad Art. 50, Reseñas Verificadas y Privacidad SIC (`lib/commerce/seed.ts`, `app/checkout/page.tsx`, `components/products/ProductDetailInteractive.tsx`):**
   - Alinear ficha, carrito, comprobante, alistamiento y Kardex del `Pack Familiar (Filtro + 2 Cartuchos)`, archivar variantes con ventas históricas, separar reseñas reales vs. demo, respaldar ofertas con historial real y añadir controles SIC de baja de marketing / supresión en `5. Clientes`.
6. **Paso 6 — Ejecución de la Suite de Pruebas Automatizadas (24+ Pruebas y los 5 Modos de Pago `$300.000 + $15.000 COP`):**
   - Ejecutar y documentar resultados antes y después con comandos reproducibles.
