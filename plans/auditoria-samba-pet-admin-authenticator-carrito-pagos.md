# Auditoría Integral Samba Pet · Admin, Microsoft Authenticator, Carrito, Pagos y Notificaciones Web Push

**Fecha efectiva en Colombia (`America/Bogota`, UTC-05:00):** `2026-12-24`  
**Proyecto:** `SAMBA PET S.A.S.` (`samba-pet` v1.0.0 · Next.js `16.4.6` Turbopack · React `19.3.0` · PostgreSQL `pg ^8.23.1`)  
**Estado del directorio local:** Carpeta de trabajo local extraída (`sambapet-main`, sin repositorio `.git` inicializado en disco local; sin SHA de commit local que inventar).  
**Dominio de referencia verificado previamente en diagnóstico de conectividad:** `https://sambapet.vercel.app` (comercio Wompi `ID 616655 — SAMBA PETS`, llave pública `pub_prod_dTPRUzaX50***`).

---

## 1. Distinción Estricta de Entornos y Evidencias

Para mantener trazabilidad forense sin mezclar pruebas con ventas reales:

1. **Producción / Despliegue en Vercel (`https://sambapet.vercel.app`):**
   - Verificado previamente en solo lectura: conectividad oficial con Wompi Producción (`ID 616655 — SAMBA PETS`) y Mercado Pago Checkout Pro, además del diagnóstico de `/api/v1/health/db` que reveló por qué el código anterior permanecía en almacenamiento efímero a pesar de conectar Neon en Vercel.
   - **Nota operativa importante:** Los cambios implementados en este directorio local (`sambapet-main`) deben desplegarse a Vercel para que la instancia pública `sambapet.vercel.app` active la lectura automática de `POSTGRES_URL` / `DATABASE_URL`, la PWA `/admin` y las migraciones aditivas `20261224000001` y `20261224000002`.
2. **Suite Automatizada Local Aislada (`npm test` · `NODE_TEST_CONTEXT`):**
   - Ejecutada al 100% sobre almacenamiento aislado de pruebas, con interceptación de correo transaccional (`lib/commerce/email.ts`), interceptación criptográfica de transporte Web Push (`setWebPushTestTransportInterceptor`) y exclusión automática de credenciales vivas (`WOMPI_*`, `MERCADOPAGO_*`, `DATABASE_URL`, `POSTGRES_*`) desde `.env.local`.
   - Ningún pedido sintético (`$1.500`, `$5.000`, `$5.001`, ni el fixture sintético de `$58.900 COP` / `5.890.000 centavos`) modifica el catálogo semilla ni toca datos reales de clientes.
3. **Teléfono Físico (iPhone iOS 16.4+ / Android):**
   - El cifrado RFC 8291 (`aes128gcm` con ECDH P-256 + HKDF-SHA-256) y la firma VAPID RFC 8292 (`ES256` IEEE P1363) fueron verificados criptográficamente con descifrado completo extremo a extremo en pruebas automatizadas, pero **la recepción visual en pantalla bloqueada de un iPhone o Android físico requiere desplegar la versión actualizada bajo HTTPS y pulsar «Activar en este dispositivo» desde el icono instalado**. Se clasifica explícitamente como comprobación física pendiente tras despliegue.

---

## 2. Diagnóstico de Causas Raíz (Antes vs. Después)

### Hallazgo Crítico A · Conexión Neon Bloqueada en Vercel y Caída Silenciosa a `/tmp` (Entrega 1.1 y 3.1)
- **Antes:**
  1. `TransactionalCommerceDB` en `lib/commerce/db.ts` exigía la bandera `process.env.SAMBA_PET_USE_POSTGRES === "true"` para activar PostgreSQL; al conectar Neon desde Vercel Storage (que inyecta `DATABASE_URL` y `POSTGRES_URL` sin esa bandera propietaria), la app ignoraba Neon y caía a `/tmp`.
  2. `verifyPostgresDatabaseHealth()` en `lib/commerce/postgres.ts` consultaba `WHERE id = 'singleton'` mientras `TransactionalCommerceDB` escribía `id = 'samba_pet_prod'`, reportando falso negativo en `/api/v1/health/db`.
  3. Ante un error transitorio de red en `withTransaction()`, no existía reintento controlado y algunas lecturas podían degradar a estado semilla local.
- **Después:**
  1. `getPooledDatabaseUrl()` y `getUnpooledDatabaseUrl()` en `lib/commerce/postgres.ts` resuelven `DATABASE_URL`, `POSTGRES_URL`, `POSTGRES_PRISMA_URL` y `NEON_DATABASE_URL`, descartando URLs de ejemplo o `localhost` en despliegues Vercel, y cargando `.env.local` exclusivamente en desarrollo local.
  2. `TransactionalCommerceDB` activa Neon automáticamente cuando existe una URL válida (`SAMBA_PET_USE_POSTGRES !== "false"`), ejecuta hasta **3 intentos con espera progresiva** ante errores transitorios de PostgreSQL y **falla cerrado (fail-closed)** si Neon no responde, sin caer silenciosamente a `/tmp` ni sobrescribir datos con semilla.

### Hallazgo Crítico B · Colisión de Identidad entre los 3 Propietarios `OWNER` y Borrado Destructivo de Semilla TOTP (Entrega 1.2 y 1.3)
- **Antes (causa raíz exacta del fallo intermitente de Microsoft Authenticator):**
  1. **Colisión en `.find()` sobre `db.staffAccounts`:** En `prepareOrConfirmStaffTotpEnrollment()` y `upsertStaffAccount()` (`lib/commerce/engine.ts`), la búsqueda del usuario evaluaba en un solo predicado `s.id === input.staffId || s.email === cleanEmail || (s.id === CANONICAL_OWNER_ID && isCanonicalOwnerEmailOrAlias(cleanEmail))`. Como `db.staffAccounts[0]` es `usr-super-admin` (`admin@sambapet.co`) y `isCanonicalOwnerEmailOrAlias("gerencia@sambapet.co")` devuelve `true`, `Array.prototype.find()` coincidía en el índice `0` (`admin@sambapet.co`) antes de llegar a `gerencia@sambapet.co` o `operaciones@sambapet.co`, sobrescribiendo el factor del primer propietario y dejando al segundo sin semilla propia.
  2. **Destrucción de MFA al leer:** En `normalizeHydratedState()` (`lib/commerce/db.ts`), si `decryptTotpSecretAtRest()` devolvía vacío por rotación o ausencia temporal de llave entre despliegues, el código ejecutaba `staff.totpSecret = undefined; staff.totpConfirmed = false;`, desactivando el MFA de la cuenta.
  3. **Falta de separación `pendingTotpSecret` vs `totpSecret` y PIN compartido activo:** Preparar un QR o usar `ADMIN_SECURITY_PIN` podía interferir con una cuenta ya vinculada.
- **Después:**
  1. Búsqueda determinista por prioridad estricta (`staffId` exacto → `email` exacto) para las 3 cuentas `OWNER` independientes (`admin@sambapet.co`, `gerencia@sambapet.co`, `operaciones@sambapet.co`).
  2. Separación atómica entre `pendingTotpSecret` (con caducidad de 10 minutos y `pendingTotpChallengeId`), `totpSecret` y `totpAuthenticatorEnrolled`. Abrir, recargar o cerrar un QR jamás altera el factor activo.
  3. Cifrado autenticado versionado `enc:aes256gcm:v2:<kid>:<iv>:<tag>:<ciphertext>` con llave dedicada `TOTP_ENCRYPTION_KEY`, lectura compatible con llaves históricas autorizadas del mismo entorno (`TOTP_PREVIOUS_ENCRYPTION_KEYS`, `ADMIN_SESSION_SECRET`, `JWT_SECRET`) y **cero borrado de semilla** ante error de descifrado (se registra `totpDecryptionIncidentAt`).
  4. Cookie firmada de desafío corto `sambapet_admin_mfa_challenge` (5 min, ligada a `uaHash` y `storeId: "samba_pet"`), bloqueo total del PIN compartido cuando `totpAuthenticatorEnrolled === true`, QR SVG 100% local (`Samba Pet` como emisor) + botón `📲 Abrir en Microsoft Authenticator` + clave manual Base32, y **8 códigos personales `SPET-XXXXX-XXXXX`** de un solo uso que conducen exclusivamente a revinculación restringida.

### Hallazgo Crítico C · Borrado Automático en Lectura de Pedidos `<= $5.000 COP` y Correlativos Específicos (Entrega 2)
- **Antes:**
  - `normalizeHydratedState()` en `lib/commerce/db.ts` contenía un filtro ` purgedTestOrderIds` que **eliminaba en cada lectura** cualquier pedido con `total <= 5000`, números `ORD-2026-000002` / `ORD-2026-000008`, y entradas `ORDER_DELETED` del historial de auditoría. Además, `EnterpriseAdminClient.tsx` ocultaba en memoria pedidos con `total <= 5000`.
- **Después:**
  - Eliminada toda purga u ocultamiento automático por monto, correlativo o antigüedad tanto en `lib/commerce/db.ts` como en `components/admin/EnterpriseAdminClient.tsx`.
  - Clasificación no destructiva `isTestOrder = true` aplicada **únicamente** cuando todas las líneas del pedido son exclusivamente `TEST-MP-1500` y existe evidencia explícita de prueba; los pedidos reales de `$1.500`, `$5.000`, `$5.001 COP`, los pedidos mixtos (`TEST-MP-1500` + alimento real) y el historial `ORDER_DELETED` se conservan íntegros.
  - `nextSequenceRef()` escanea pedidos activos e historial `auditLogs` y usa el año efectivo de Colombia (`America/Bogota`) para impedir colisiones tras restauraciones o compras simultáneas.
  - Añadido diagnóstico forense de **solo lectura y cero escrituras** en `scripts/verify-reported-order-readonly.mts` (`npm run audit:readonly-order -- --order=ORD-2026-XXXXXX`).

### Hallazgo Crítico D · Stock Compartido (Bolsa/Caja/Kit), Doble Conteo de Reservadas y Conciliación Multi-Intento (Entrega 3)
- **Antes:**
  1. Agregar simultáneamente al carrito una bolsa individual y una caja mayorista que consumen la misma bolsa física validaba cada línea por separado en vez de agrupar la demanda física total por componente y bodega.
  2. `KIT-001` conservaba un componente heredado `ACC-001` en `lib/commerce/seed.ts`.
  3. El token de recuperación `/cart?recover=...` tenía 2 segmentos sin caducidad (`TTL`).
  4. Un pedido con un primer intento `DECLINED` y un segundo intento `APPROVED` sobre la misma referencia sobrescribía la fila única de `payments` (además de existir `payments_reference_key` `UNIQUE(reference)` en DDL).
  5. En `AdminInventorySection.tsx`, `lvl.unavailable` incluía `lvl.reserved` mientras la columna `Reservadas` también sumaba `lvl.reserved`, contabilizando dos veces cada bolsa reservada.
  6. Los filtros **Hoy / Últimos 7 días / Últimos 30 días** en `EnterpriseAdminClient.tsx` usaban ventanas móviles (`24h * N`) desde la hora UTC del navegador en lugar de medianoche de `America/Bogota`.
- **Después:**
  1. `validateCartLinesSharedComponentStock()` agrupa toda la demanda física expandiendo `unitsPerPack` + `baseStockVariantId` y listas de materiales BOM (`bundleComponents`) antes de aceptar cambios en carrito y checkout; `ACC-001` y `ACC-001-CAJA20` quedan bloqueados para venta/recompra/recuperación y `KIT-001` contiene únicamente alimentos caninos.
  2. Token opaco firmado de 4 segmentos `<cartId>.<expBase36>.<nonce>.<sig>` con TTL de 14 días y cero PII; `restoreAbandonedCartByToken()` deduplica líneas, recalcula precios y ajusta cantidades al stock compartido vigente informando al comprador; `upsertPersistentCartSession()` jamás revierte un carrito `CONVERTED`.
  3. `checkoutIdempotencyKey` vinculado a `checkoutPayloadHash` (devuelve `409` vía `CheckoutIdempotencyConflictError` si cambia el contenido) y persistencia de `CheckoutDraftSnapshot`.
  4. Migración aditiva `20261224000001_samba_pet_payments_multi_attempt_and_sync_leases` que retira `payments_reference_key` y crea `uidx_payments_provider_env_merchant_extid`, `payment_incidents` y `distributed_sync_leases`.
  5. Conciliación unificada en 3 canales:
     - **Canal 1 (`/api/v1/webhooks/payments`):** SHA-256 oficial de Wompi (`signature.properties`) y manifiesto HMAC-SHA256 de Mercado Pago contrastando `data.id` de URL vs cuerpo, respondiendo `503` si falla la persistencia.
     - **Canal 2 (`/rastrear`):** Acepta `?id=` (Wompi) y `?payment_id=` (Mercado Pago) sin `orden`, consulta solo ese pago sin disparar barridos globales, protege PII exigiendo token independiente y muestra *«Estamos verificando tu pago. Evita pagar de nuevo mientras lo confirmamos.»* ante estado incierto.
     - **Canal 3 (`/api/v1/automation/run` + `vercel.json`):** Cron cada 5 minutos autenticado por `Bearer CRON_SECRET` / `AUTOMATION_CRON_SECRET` que ejecuta `runSafeProductionReconciliationWorkflows()` con el panel cerrado, lease distribuido, backoff ante `429` (`fetchWithGatewayRetry`), aislamiento entre Wompi y Mercado Pago, y cero guías ficticias.
  6. Ecuación exacta en `computeInventoryRowAccounting()`: `noDisponibles = damaged + qualityControl + safetyStock` y `existencias = disponibles + reservadas + comprometidas + noDisponibles`, bloqueo de guías duplicadas por transportadora, edición de guía (`updateShipmentTrackingGuide`) sin doble descuento y cortes a medianoche `America/Bogota` (`computeBogotaMidnightCutoffMs`).

### Hallazgo E · PWA Administrativa Instalable y Web Push RFC 8291/8292 (Entregas 4 y 5)
- **Implementado y verificado:**
  1. PWA `Samba Pet Admin` aislada bajo `/admin` (`app/admin/layout.tsx`, `app/admin/manifest.webmanifest/route.ts`, `app/admin/sw.js/route.ts`, `components/admin/AdminPwaRegistrar.tsx`) con `Service-Worker-Allowed: /admin`, CSP `worker-src 'self'; manifest-src 'self'`, **cero caché privada** (purga `caches.keys()` al activar), pantalla segura offline `503` advirtiendo que una notificación nunca autoriza despacho, y apertura directa de `/admin/orders/[id]` con reanudación `returnToPath` tras MFA si la sesión caducó.
  2. Motor Web Push propio sobre `node:crypto` en `lib/commerce/web-push.ts`: cifrado de carga **RFC 8291 (`aes128gcm`, ECDH P-256 + HKDF-SHA-256)** y autenticación **VAPID RFC 8292 (`ES256` IEEE P1363)** con `TTL: 86400` y `Urgency: high`, protección anti-SSRF por lista blanca (`*.push.apple.com`, `fcm.googleapis.com`, Mozilla Autopush, WNS), respaldo VAPID cifrado con AES-256-GCM (`ensureAdminVapidCredentials`), cola duradera en la misma transacción del pago con `UNIQUE (dedupe_key)`, despacho post-commit, retiro automático en `404`/`410`, backoff exponencial en `429`/`5xx`, modo privado **Ocultar importes**, cero PII del comprador y panel móvil `components/admin/AdminNotificationsSection.tsx`.

---

## 3. Verificación Paso a Paso del Recorrido Sintético ($58.900 COP = 5.890.000 centavos)

Ejecutado y comprobado automáticamente en el Subtest 17 y Subtest 20 de `tests/samba-pet-e2e.test.mts` (fixtures exclusivamente sintéticos `SYNTH-DOG-2KG-WMP` y `SYNTH-DOG-2KG-MP`, sin alterar el catálogo semilla):

| Paso | Estado Observado (Wompi / PSE) | Estado Observado (Mercado Pago) |
|---|---|---|
| 1. Stock inicial aislado | `240` físicas / `240` disponibles / `0` reservadas / `0` comprometidas | `240` físicas / `240` disponibles / `0` reservadas / `0` comprometidas |
| 2. Carrito activo | `abandoned_carts` en estado `ACTIVE` (1 bolsa × `$58.900 COP`) | Presentación 1 bolsa × `$58.900 COP` |
| 3. Checkout `pending_payment` | Reserva temporal 30m: `240` físicas / `239` disponibles / `1` reservada / `0` comprometida | Reserva temporal 30m: `240` físicas / `239` disponibles / `1` reservada / `0` comprometida |
| 4. Aprobación autoritativa | `amountInCents = 5890000` (`COP`, `APPROVED`): `240` físicas / `239` disponibles / `0` reservadas / `1` comprometida; carrito `CONVERTED`; `1` única venta | `transaction_amount = 58900` (`COP`, `approved`): `240` físicas / `239` disponibles / `0` reservadas / `1` comprometida; `1` única venta |
| 5. Alerta Web Push | `1` entrega cifrada `aes128gcm` por dispositivo autorizado (`TTL: 86400`, `Urgency: high`, cero PII del comprador, `targetUrl: /admin/orders/<id>`) | `1` entrega cifrada `aes128gcm` por dispositivo autorizado (fallo simulado `503`/`410` no revierte el pago confirmado) |
| 6. Despacho con guía única | `FULFILLMENT_DEDUCTION` descuenta `1` unidad comprometida una sola vez; editar guía no vuelve a descontar | Bloqueo verificado si se intenta reutilizar la misma guía de la transportadora en otro pedido |
