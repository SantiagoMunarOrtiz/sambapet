# Reporte de Vista Previa Local · Samba Pet: Simplificación de Compra (5 s), Rendimiento Web y Avisos Multi-Equipo

**Fecha en Colombia (`America/Bogota`, UTC-05:00):** `2026-12-24`  
**URL de Vista Previa Local Activa (aislada de producción):** `http://localhost:3100` (`/` tienda pública · `/products` catálogo · `/products/galletas-de-higado-samba-pet` ficha · `/distribuidores` mayoristas · `/admin` Samba Pet Admin)  
**Estado de rama/árbol:** Directorio local `sambapet-main` (sin repositorio `.git` inicializado localmente; cero `git push`, cero despliegues a producción y cero envíos a usuarios reales).

---

## 1. Comparativa Antes vs. Después (Medida en Laboratorio con `Chrome/159.0.8154.113` sobre Build de Producción `next start`)

Evidencia cruda persistida en `artifacts/lab-metrics-before.json`, `artifacts/lab-metrics-after.json`, `artifacts/screenshots/before/` (44 capturas PNG) y `artifacts/screenshots/after/` (45 capturas PNG) en `360×800`, `390×844`, `1280×720` y `1440×900`.

| Métrica de Laboratorio (`390×844` Móvil) | Antes (`before`) | Después (`after`) | Mejora / Objetivo |
|---|---:|---:|---|
| **Animaciones decorativas en ejecución (`runningAnimationsTotal`)** | `3` (`samba-marquee-scroll` + `2× samba-edge-pulse`) | **`0`** | `-100%` (Criterio: `0` activas fuera de vista) |
| **Animaciones activas fuera de pantalla al bajar (`offscreenAnimationsAtBottom`)** | `3` | **`0`** | `-100%` (Criterio cumplido) |
| **Videos secundarios con `src` antes de hacer scroll (`videosWithSrcBeforeScroll`)** | `2` (`video-intro.mp4`, `video-intro2.mp4`) | **`0`** (`[]`) | `-100%` (Carga diferida comprobada al acercarse/reproducir) |
| **Recálculos de estilo en reposo 2,5 s con CPU 4× (`idle2500msRecalcStyleDelta`)** | `150` | **`0`** | `-100%` (Eliminado `setInterval(..., 1000)` + CSS infinito) |
| **Trabajo del hilo principal en reposo 2,5 s con CPU 4× (`idle2500msTaskDeltaMs`)** | `133 ms – 152 ms` (prom. `142,5 ms`) | **`25 ms – 52 ms`** (prom. `38,5 ms`) | **`-73%`** de consumo continuo en reposo |
| **Tiempo total de tareas en carga tibia (`mobileNormalWarm0.taskDurationMs`)** | `378 ms` | **`318 ms`** | **`-15,9%`** |
| **Recálculos de estilo en carga fría con CPU 4× (`recalcStyleCount`)** | `336` | **`242`** | **`-28,0%`** |
| **LCP en carga fría con CPU 4× (`mobileCpu4xCold.lcpMs`)** | `372 ms` | **`368 ms`** (`IMG_7046.webp`) | Cumple objetivo `≤ 2.500 ms` |
| **CLS en todos los perfiles (`cls`)** | `0,0000` | **`0,0000`** | Cumple objetivo `≤ 0,10` |
| **Cuadros demorados `> 34 ms` durante scroll (`delayedFramesOver34ms`)** | `0` | **`0`** (`maxFrameDeltaMs: 16,8 ms`) | Fluidez `60 fps` sostenida |
| **Latencia de cambio de presentación Bolsa → Caja (`selectWeightMs`)** | `27,8 ms` | **`13,4 ms`** | **`-51,8%`** (Cumple objetivo INP `≤ 200 ms`) |
| **Latencia de apertura de Reseñas (`openReviewsMs`)** | `31,9 ms` *(navegaba a `/#reviews`)* | **`29,9 ms`** *(abre cajón unificado in-situ)* | Conserva variante `?sku=`, scroll y foco (`≤ 200 ms`) |
| **Tamaño del documento HTML inicial (`Document.bytes`)** | `42.956 B` | **`37.688 B`** | **`-12,3%`** |
| **Service Workers sobre tienda pública `/` (`publicRootSwCount`)** | `0` | **`0`** | `/admin/sw.js` confinado exclusivamente a `/admin` |

> **Nota sobre campo vs. laboratorio:** Los valores anteriores corresponden a **mediciones reproducibles de laboratorio** en `Chrome/159.0.8154.113` local (`macOS arm64`) con perfiles normal, CPU ralentizada `4×` y red móvil `4G` simulada (`150 ms` RTT, `1,6 Mbps`). Las métricas reales de campo (p75 CrUX) solo se obtienen tras tráfico de visitantes reales y nunca se atribuyen por adelantado a ventas.

---

## 2. Evidencia de Lote Individual, Lote Colectivo Multi-Equipo, Venta con Panel Cerrado y Solicitud Mayorista

Comprobado en los Subtests 21 y 22 de `tests/samba-pet-e2e.test.mts` con cifrado RFC 8291 (`aes128gcm`) y firma VAPID ES256 reales sobre transporte push interceptado:

### A. Lote Colectivo `Probar en todos (3)` (Emitido por `gerencia@sambapet.co` sin suscripción local)
- **ID de Lote:** `batch-treq-lote-uno` (reintento con la misma clave conserva `batch-treq-lote-uno` y sus `3` `dedupeKey`; segundo toque deliberado `batch-treq-lote-dos` genera `3` nuevas = `6` claves únicas en total).
- **Carga útil enviada (cero efectos comerciales):** `PRUEBA · Samba Pet Admin` — `Venta simulada de alimento para perros · Sin cobro` (`0` pedidos, `0` reservas, `0` pagos).
- **Resultados por alias en lote con respuestas mixtas (`batch-treq-mixed-201-410-429`):**
  1. `iPhone de ventas` (`admin@sambapet.co` · instalación 1) → **Aceptado por el proveedor (HTTP 201)** *(no marcado como abierto/leído)*.
  2. `Android de bodega` (`bodega.medellin@sambapet.co` · `wh-med-01`) → **Pendiente de reintento (HTTP 429 · `Retry-After: 45s` respetado)**.
  3. `Escritorio comercial` (`admin@sambapet.co` · instalación 2 de la misma cuenta) → **Fallido / Suscripción retirada (HTTP 410)** *(retira solo esta instalación; el resto del lote continúa)*.
  4. `Equipo otro entorno` (`staging-foreign`) → **Omitido con motivo** *(aislamiento de entorno)*.

### B. Lote Individual por Fila `Probar solo en este equipo`
- **ID de Lote:** `batch-single-row-iphone-1` → envía **1 sola entrega** exclusivamente a `iPhone de ventas` (`HTTP 201`).
- Al pulsar `Probar solo en este equipo` sobre una fila revocada (`410`), devuelve `REVOKED_SKIPPED` explicando el motivo **sin elegir otro dispositivo**.
- Ante respuesta `HTTP 401/403`, registra diagnóstico de configuración VAPID **sin revocar la suscripción del usuario**.

### C. Venta Simulada con el Panel Cerrado + Reinicio del Trabajador + Doble Trabajador Concurrente
- Con `/admin` cerrado y tras `commerceDb.simulateWorkerRestart()`, una venta aprobada en Wompi (`ORD-2026-...`) y un anticipo consecutivo en Mercado Pago (`COD_SHIPPING_PREPAID`) generan etiquetas (`tag`) independientes que **no se sustituyen** (`Nueva venta confirmada` vs. `Anticipo de envío recibido` con `Productos pendientes de recaudo`).
- Si un equipo se revoca antes del envío en segundo plano, el despachador revalida permisos justo antes de enviar (`REVOKED_SKIPPED`), y dos trabajadores concurrentes (`worker-alpha` y `worker-beta`) reclaman entregas con lease atómico (`claimedBy` / `claimedUntil`) enviando **una sola alerta por instalación activa**.

### D. Solicitud de Distribución con Doble Toque Simultáneo
- Dos envíos simultáneos con `B2B-DOUBLE-TAP-KEY-001` crean **1 única solicitud CRM**, responden `«Solicitud recibida (...)»`, y producen **`0` ventas**, **`0` reservas de inventario** y **`0` notificaciones de pago**.

---

## 3. Guía Breve de Validación para el Equipo de Ventas

1. **iPhone (iOS 16.4+):** Abrir el dominio HTTPS oficial en **Safari** → entrar a `/admin` → pulsar **Compartir → Agregar a Inicio** → abrir el icono **Samba Admin** desde la pantalla de inicio → iniciar sesión con **Microsoft Authenticator** → entrar a **Configuración → 🔔 Notificaciones** → escribir un alias identificable (ej. `iPhone de ventas · Liz`) → pulsar **Activar en este dispositivo**.
2. **Android / Escritorio:** Abrir `/admin` en Chrome o Edge → instalar la aplicación desde el menú del navegador → iniciar sesión con **Microsoft Authenticator** → **Configuración → 🔔 Notificaciones** → asignar alias (ej. `Android de bodega` o `Escritorio comercial`) → pulsar **Activar en este dispositivo**.
3. **Si el permiso fue denegado antes:** El panel muestra cómo habilitarlo en **Ajustes → Notificaciones → Samba Admin** (iOS) o en el icono de permisos junto a la URL (Android/Escritorio) sin insistir con ventanas repetidas.
4. **Prueba comparativa desde un único equipo autorizado:** Pulsar primero **Probar solo en este equipo** en una fila y luego **Probar en todos (N)** con las demás apps cerradas y pantallas bloqueadas, registrando por alias el `batchId`, la hora de Bogotá, el estado del proveedor (`HTTP 201`) y la visualización real en pantalla.

---

## 4. Comandos Reproducibles, Migraciones y Reversión

```bash
# 1. Verificación estricta de tipos, suite de 23 pruebas E2E/multi-equipo, linter y build de producción
npx tsc --noEmit
npm test
npm run lint
npm run build

# 2. Repetir mediciones de laboratorio y las 45 capturas comparables (360x800, 390x844, 1280x720, 1440x900)
npm run lab:measure -- --phase=after

# 3. Iniciar vista previa local aislada (sin tocar Neon ni pasarelas reales)
QUAVITE_DATA_DIR=/tmp/samba-pet-local-preview-db SAMBA_PET_USE_POSTGRES=false npm run start -- -p 3100
```

- **Dependencias nuevas:** Ninguna (`0` paquetes externos añadidos; todo usa Next.js `16.4.6`, React `19.3.0`, `node:crypto` y Chrome CDP nativo).
- **Migración aditiva PostgreSQL (`lib/commerce/postgres.ts`):** Columnas `ADD COLUMN IF NOT EXISTS` (`installation_id`, `assigned_warehouse_id` en `admin_push_subscriptions`; `batch_id`, `claimed_by`, `claimed_until`, `transport_uncertain` en `admin_push_deliveries`). Reversión segura sin pérdida de ventas: `ALTER TABLE admin_push_deliveries DROP COLUMN IF EXISTS batch_id, DROP COLUMN IF EXISTS claimed_by, DROP COLUMN IF EXISTS claimed_until, DROP COLUMN IF EXISTS transport_uncertain; ALTER TABLE admin_push_subscriptions DROP COLUMN IF EXISTS installation_id, DROP COLUMN IF EXISTS assigned_warehouse_id;`.
