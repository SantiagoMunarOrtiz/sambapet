# Resumen Ejecutivo de Cambios · Samba Pet (`2026-12-24` Colombia)

**Fecha real en Colombia (`America/Bogota`, UTC-05:00):** `2026-12-24`  
**Comercio:** `SAMBA PET S.A.S.`  
**Estado del árbol local:** Directorio local `sambapet-main` verificado en compilación, tipos, linter y pruebas E2E (`sin repositorio .git inicializado localmente`).

---

## 1. Resumen de las Cinco Entregas y Causas Raíz Corregidas

1. **Entrega 1 · Acceso Administrativo, Neon PostgreSQL y Microsoft Authenticator Individual:**
   - **Causa raíz corregida:** `TransactionalCommerceDB` requería una variable no estándar (`SAMBA_PET_USE_POSTGRES=true`), `normalizeHydratedState()` borraba `totpSecret` si fallaba el descifrado entre despliegues, y el predicado `.find()` en `prepareOrConfirmStaffTotpEnrollment()` / `upsertStaffAccount()` colisionaba en `db.staffAccounts[0]` (`admin@sambapet.co`) cuando `gerencia@sambapet.co` u `operaciones@sambapet.co` vinculaban su autenticador.
   - **Solución:** Detección automática de `DATABASE_URL` / `POSTGRES_URL` / `NEON_DATABASE_URL` con modo fail-closed (sin caída silenciosa a `/tmp`), 3 cuentas `OWNER` independientes con búsqueda exacta por `staffId` → `email`, cookie corta de desafío pre-MFA (`sambapet_admin_mfa_challenge`), separación estricta `pendingTotpSecret` / `totpSecret` / `totpAuthenticatorEnrolled`, bloqueo del PIN compartido en cuentas vinculadas, cifrado AES-256-GCM versionado (`v2:<kid>`) con compatibilidad de lectura histórica, QR SVG local (`Samba Pet`) + `📲 Abrir en Microsoft Authenticator` + clave Base32 y 8 códigos personales `SPET-XXXXX-XXXXX` de revinculación restringida.

2. **Entrega 2 · Preservación Total de Pedidos Históricos y Auditoría en Solo Lectura:**
   - **Causa raíz corregida:** `normalizeHydratedState()` y `EnterpriseAdminClient.tsx` eliminaban u ocultaban al leer cualquier pedido con `total <= $5.000 COP`, correlativos `ORD-2026-000002` / `ORD-2026-000008` y registros `ORDER_DELETED`.
   - **Solución:** Eliminado todo borrado u ocultamiento automático en lectura; clasificación `isTestOrder = true` limitada estrictamente a pedidos compuestos exclusivamente por `TEST-MP-1500` con evidencia de prueba (conservando pedidos reales de `$1.500`, `$5.000`, `$5.001 COP` y mixtos); correlativos `nextSequenceRef()` protegidos contra colisiones con año efectivo de Colombia; script forense `scripts/verify-reported-order-readonly.mts` (`npm run audit:readonly-order`).

3. **Entrega 3 · Carrito con Stock Compartido, Checkout Idempotente, Conciliación de 3 Canales y Reglas Financieras:**
   - **Causa raíz corregida:** Validación por línea sin agrupar bolsas/cajas/kits, referencia heredada `ACC-001` en `KIT-001`, token de recuperación sin TTL, restricción `UNIQUE(reference)` que impedía múltiples intentos sobre la misma referencia, doble conteo de `reserved` en `noDisponibles`, y cortes de fecha en UTC del navegador.
   - **Solución:** `validateCartLinesSharedComponentStock()` para bolsas, cajas (`unitsPerPack`) y kits BOM (`KIT-001` depurado; `ACC-001` bloqueado); token opaco firmado de 4 segmentos con TTL; `checkoutIdempotencyKey` + `checkoutPayloadHash` (`409` ante cambio de contenido) + `CheckoutDraftSnapshot`; conciliación unificada por Webhook (`503` ante fallo de persistencia), `/rastrear` (`?id=` / `?payment_id=` sin `orden` y sin barrido global) y Cron Bearer (`/api/v1/automation/run` + `vercel.json`) con lease distribuido y retry ante `429`; soporte completo de reintentos `DECLINED` → `APPROVED`, `DUPLICATE_SURPLUS_HOLD`, `VOIDED`, `CHARGEBACK`, `UNMATCHED_EXTERNAL_PAYMENT`, `"Pagado sin stock"`, anticipo contraentrega (`COD_SHIPPING_PREPAID`), ecuación exacta de inventario, bloqueo de guías duplicadas y cortes a medianoche `America/Bogota`.

4. **Entrega 4 · PWA Instalable `Samba Pet Admin`:**
   - **Solución:** `app/admin/layout.tsx`, `app/admin/manifest.webmanifest/route.ts`, `app/admin/sw.js/route.ts` y `components/admin/AdminPwaRegistrar.tsx` con alcance exclusivo `/admin`, CSP `worker-src 'self'; manifest-src 'self'`, cero caché privada, modo seguro sin conexión (`503`) y apertura directa de `/admin/orders/[id]` con reanudación `returnToPath` tras MFA.

5. **Entrega 5 · Alertas Web Push de Ventas Confirmadas (Wompi y Mercado Pago):**
   - **Solución:** Implementación RFC 8291 (`aes128gcm`) + RFC 8292 (`VAPID ES256`) en `lib/commerce/web-push.ts` (`TTL: 86400`, `Urgency: high`), lista blanca anti-SSRF (`*.push.apple.com`, `fcm.googleapis.com`, Autopush, WNS), `scripts/generate-vapid-keys.mts` (`npm run push:generate-vapid`), identidad VAPID estable con respaldo cifrado AES-256-GCM, encolado transaccional con `UNIQUE (dedupe_key)` y envío post-commit, modo privado **Ocultar importes**, cero PII del comprador y sección móvil **Configuración → 🔔 Notificaciones** (`components/admin/AdminNotificationsSection.tsx`).

---

## 2. Archivos Creados y Modificados

- **Seguridad, Base de Datos y Motor Comercial:**
  - `lib/commerce/postgres.ts`, `lib/commerce/postgres-sync-bridge.mjs`, `lib/commerce/db.ts`, `lib/commerce/auth.ts`, `lib/commerce/types.ts`, `lib/commerce/seed.ts`, `lib/commerce/engine.ts`, `lib/commerce/payments.ts`, `lib/commerce/abandoned-carts.ts`, `lib/commerce/email.ts`, `lib/commerce/automation.ts`, `lib/commerce/web-push.ts`, `lib/utils/index.ts`.
- **Acciones de Servidor, Rutas API y PWA `/admin`:**
  - `app/actions/commerce.ts`, `app/actions/cart.ts`, `app/api/v1/webhooks/payments/route.ts`, `app/api/v1/automation/run/route.ts`, `app/admin/layout.tsx`, `app/admin/manifest.webmanifest/route.ts`, `app/admin/sw.js/route.ts`, `app/admin/page.tsx`, `app/admin/orders/[id]/page.tsx`, `app/rastrear/page.tsx`, `next.config.ts`, `vercel.json`.
- **Componentes Administrativos y Herramientas CLI / Pruebas:**
  - `components/admin/AdminLoginGate.tsx`, `components/admin/AdminPwaRegistrar.tsx`, `components/admin/AdminNotificationsSection.tsx`, `components/admin/AdminInventorySection.tsx`, `components/admin/EnterpriseAdminClient.tsx`.
  - `scripts/generate-vapid-keys.mts`, `scripts/verify-reported-order-readonly.mts`, `tests/samba-pet-e2e.test.mts`, `.env.example`, `package.json`.

---

## 3. Migraciones Aditivas de Neon PostgreSQL y Reversión Sin Pérdida de Ventas

Registradas automáticamente de forma idempotente en `ensurePostgresMigrationsApplied()` (`lib/commerce/postgres.ts`) hasta la versión `20261224000002_samba_pet_payments_and_admin_web_push_pwa`:

1. **`20261224000001_samba_pet_payments_multi_attempt_and_sync_leases`:**
   - Elimina de forma segura `payments_reference_key` (`ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_reference_key`) para permitir conservar múltiples intentos externos sobre la misma referencia.
   - Añade columnas aditivas (`store_id`, `environment`, `surplus_hold_cop`, `incident_id`) e índice único parcial `uidx_payments_provider_env_merchant_extid` sobre `(store_id, provider, environment, external_transaction_id) WHERE external_transaction_id IS NOT NULL`.
   - Crea tablas `payment_incidents` y `distributed_sync_leases`.
2. **`20261224000002_samba_pet_payments_and_admin_web_push_pwa`:**
   - Crea `admin_push_subscriptions`, `admin_push_deliveries` (con `UNIQUE (dedupe_key)`) y `admin_vapid_keystore`.
3. **Comprobación de integridad y reversión segura (sin tocar `orders`, `order_items`, `payments` ni `commerce_state_store`):**
   - Todas las operaciones DDL son `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`.
   - En caso de requerir revertir únicamente el subsistema Web Push y leases sin perder ninguna venta ni intento de pago:
     ```sql
     DROP TABLE IF EXISTS admin_push_deliveries;
     DROP TABLE IF EXISTS admin_push_subscriptions;
     DROP TABLE IF EXISTS admin_vapid_keystore;
     DROP TABLE IF EXISTS distributed_sync_leases;
     ```

---

## 4. Variables de Entorno Necesarias (Solo Nombres, Cero Secretos)

| Variable | Propósito en Samba Pet |
|---|---|
| `DATABASE_URL` / `POSTGRES_URL` | Cadena pooled de Neon PostgreSQL inyectada por Vercel Storage |
| `DATABASE_URL_UNPOOLED` / `POSTGRES_URL_NON_POOLING` | Cadena directa de Neon para migraciones DDL |
| `ADMIN_SESSION_SECRET` | Secreto HMAC de sesiones `/admin` y cookie de desafío pre-MFA |
| `TOTP_ENCRYPTION_KEY` | Llave dedicada para cifrado AES-256-GCM (`v2`) de semillas Microsoft Authenticator |
| `TOTP_PREVIOUS_ENCRYPTION_KEYS` | (Opcional) Llaves históricas separadas por coma durante rotación de `TOTP_ENCRYPTION_KEY` |
| `ADMIN_MASTER_PASSWORD` / `ADMIN_SECURITY_PIN` | Contraseña inicial y PIN exclusivo de primera vinculación (bloqueado tras activar TOTP) |
| `WOMPI_ENVIRONMENT` / `WOMPI_LIVE_PAYMENTS_AUTHORIZED` | Modo `production` y autorización explícita de recaudo real |
| `NEXT_PUBLIC_WOMPI_PUBLIC_KEY` | Llave pública de comercio Wompi Samba Pet |
| `WOMPI_PRIVATE_KEY` / `WOMPI_INTEGRITY_SECRET` / `WOMPI_EVENTS_SECRET` | Llave privada, secreto de integridad SHA-256 y secreto de eventos webhook Wompi |
| `MERCADOPAGO_ACCESS_TOKEN` / `MERCADOPAGO_WEBHOOK_SECRET` | Token servidor Checkout Pro / Payments API y secreto HMAC `x-signature` Mercado Pago |
| `CRON_SECRET` / `AUTOMATION_CRON_SECRET` | Secreto Bearer requerido por `/api/v1/automation/run` para conciliación con panel cerrado |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Identidad VAPID ES256 (`mailto:notificaciones@sambapet.co`) para Web Push |
| `VAPID_KEYSTORE_SECRET` | (Opcional) Llave externa para cifrar respaldo VAPID AES-256-GCM |

---

## 5. Instrucciones Paso a Paso para el Equipo de Ventas (iPhone y Android)

### En iPhone (iOS 16.4 o posterior)
1. Abrir **Safari** en el iPhone e ingresar al dominio HTTPS oficial de Samba Pet en la ruta `/admin`.
2. Tocar el botón **Compartir** (cuadrado con flecha hacia arriba en la barra inferior de Safari) y seleccionar **Agregar a Inicio**.
3. Confirmar que esté activo **Abrir como app web** (si iOS lo muestra) y pulsar **Agregar**.
4. Cerrar Safari y abrir la aplicación desde el nuevo icono **Samba Admin** en la pantalla de inicio del iPhone.
5. Iniciar sesión con correo corporativo, contraseña personal y el código de 6 dígitos de **Microsoft Authenticator**.
6. Ir a **Configuración → 🔔 Notificaciones** (o tocar el acceso directo **🔔 Notificaciones** en la barra superior).
7. Tocar **Activar en este dispositivo**, aceptar el permiso nativo de notificaciones de iOS y pulsar **Enviar prueba**.
8. Bloquear el iPhone o cerrar la app para confirmar la llegada del aviso en pantalla bloqueada. *(Opcional: activar **Ocultar importes** si se desea modo privado en pantalla bloqueada).*

### En Android (Chrome / Edge compatible)
1. Abrir `/admin` en **Google Chrome**, tocar el menú `⋮` (o el aviso de instalación) y elegir **Instalar aplicación / Agregar a la pantalla principal**.
2. Abrir **Samba Pet Admin** desde su icono independiente, completar el acceso con **Microsoft Authenticator**, entrar a **🔔 Notificaciones**, pulsar **Activar en este dispositivo**, conceder el permiso y tocar **Enviar prueba**.

---

## 6. Conteos Comprobados de Verificación Local y Riesgos Residuales

- **TypeScript (`npx tsc --noEmit`):** `0` errores.
- **Suite E2E y Seguridad (`npm test` · `tests/samba-pet-e2e.test.mts`):** `21` pruebas ejecutadas, `21` aprobadas, `0` fallidas (incluye los 20 subtests de marca, MFA de 3 propietarios, historial `$1.500/$5.000/$5.001`, los 12 escenarios comerciales, PWA `/admin` y Web Push RFC 8291/8292).
- **Linter (`npm run lint`):** `0` errores (`169` advertencias preexistentes de variables no usadas, código de salida `0`).
- **Compilación de Producción (`npm run build` · Next.js `16.4.6` Turbopack):** `29/29` rutas compiladas con éxito (`0` errores).
- **CLI VAPID y Auditoría Solo Lectura:** `npm run push:generate-vapid` y `npm run audit:readonly-order -- --order=ORD-2026-000001` ejecutados con código de salida `0` y sin exponer llaves privadas.

### Comprobaciones pendientes tras publicar en Vercel
1. Desplegar el árbol actualizado a Vercel y configurar en **Vercel → Environment Variables** `TOTP_ENCRYPTION_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` junto con las llaves de Wompi, Mercado Pago y Neon ya conectadas.
2. Verificar en `https://sambapet.vercel.app/api/v1/health/db` que responda HTTP `200` con `"storageAdapter": "POSTGRES_CONFIGURED"`.
3. Realizar la comprobación física en un iPhone (iOS 16.4+) y un Android instalando **Samba Pet Admin** desde la pantalla de inicio y pulsando **Enviar prueba** con el teléfono bloqueado.
