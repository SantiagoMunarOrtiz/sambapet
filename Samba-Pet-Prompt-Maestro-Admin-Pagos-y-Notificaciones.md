# Samba Pet | Prompt maestro de implementación y verificación

Actúa en **modo Code** como ingeniero sénior de Next.js, TypeScript, Neon PostgreSQL, seguridad de aplicaciones, comercio electrónico y pruebas. Trabaja exclusivamente en el proyecto **Samba Pet**, empresa de alimentos para perros con venta al consumidor y canal de distribuidores en Colombia.

**Objetivo.** Que cada propietario entre a `/admin` con su propio Microsoft Authenticator, que ninguna venta se pierda o se duplique y que el equipo reciba en el iPhone una sola alerta de **Samba Pet Admin** por cada venta confirmada, tanto por Wompi como por Mercado Pago. El flujo debe seguir operando si el cliente cierra la pestaña y nadie tiene el panel abierto.

Inspecciona, implementa, prueba, corrige y vuelve a probar. Completa las cinco entregas de este documento. Los nombres de funciones y rutas son pistas para localizar la implementación. Si el repositorio usa otros nombres, identifica sus equivalentes y evita crear dos sistemas paralelos. Cada afirmación de éxito debe tener evidencia propia de Samba Pet.

## Antes de cambiar el proyecto

1. Lee `AGENTS.md`, `package.json`, el esquema, las migraciones y la configuración de despliegue. Registra rama, SHA inicial, cambios locales, versiones y pruebas de partida. Respeta los cambios ajenos. Confirma que la rama, el entorno de Vercel, el dominio y la base pertenecen a Samba Pet.
2. Revisa qué controla hoy el catálogo, el carrito, el pago y el inventario. Si existe una plataforma externa que ya procesa pedidos, identifica la fuente de verdad antes de conectar otro cobro o descontar stock. Si aún se usa JSON local, prepara una migración comprobable a PostgreSQL con respaldo, comparación de totales y reversión.
3. Aísla por marca y entorno las bases, cuentas de recaudo, llaves, cookies, sesiones, correos, webhooks, suscripciones push, almacenamiento y analítica. No copies usuarios, pedidos, identificadores, credenciales, claves VAPID ni resultados de pruebas de otra tienda. Verifica el aislamiento antes de ejecutar scripts.
4. Trabaja primero en una vista previa de Samba Pet con datos sintéticos, PostgreSQL aislado, pagos en sandbox, correo interceptado y dispositivos de prueba autorizados. Comprueba la configuración del comercio, NIT, remitente, dominio y credenciales sin revelar valores sensibles. Si falta algo, continúa con las tareas independientes y registra el bloqueo exacto.
5. Conserva el diseño y los recorridos existentes. Limita los cambios públicos a lo necesario para compra, recuperación y rastreo. Mantén **Encuentra su alimento**, **Reseñas** y **Ser distribuidor** con sus destinos propios. No agregues accesorios, alimentos de otras marcas, precios ficticios a producción ni afirmaciones nutricionales sin respaldo.

## Entrega 1 · Acceso administrativo y Microsoft Authenticator

### 1.1 Conexión correcta con Neon

Revisa `lib/commerce/postgres.ts`, `ensureEnvLocalLoaded()`, `getPooledDatabaseUrl()` y `lib/commerce/postgres-sync-bridge.mjs`. Descarta valores de ejemplo y conexiones locales heredadas cuando se requiera Neon. Respeta las variables del entorno desplegado y carga `.env.local` únicamente en desarrollo cuando corresponda. Valida la conexión efectiva del servidor, acciones, tareas y scripts sin registrar contraseñas ni cadenas de conexión.

Si la base o las claves necesarias fallan, deniega el acceso de forma segura, conserva los datos y muestra un error recuperable. No restablezcas MFA, no inicialices cuentas por defecto ni cambies de base en silencio.

### 1.2 Tres propietarios independientes

- Verifica en la configuración privada las **tres identidades OWNER de Samba Pet**. Comprueba en el servidor la misma autorización efectiva para cada propietario, con identidad estable, factor individual, sesiones separadas y auditoría por actor. Nunca concedas privilegios por escribir un correo. Conserva los límites de bodega y visibilidad financiera de los demás roles.
- Reproduce el fallo intermitente. Distingue una sesión válida, un QR pendiente, una semilla huérfana, una llave que cambió entre despliegues y una sesión creada sin comprobar el segundo factor. Registra el diagnóstico sin exponer secretos.
- Exige correo, contraseña y TOTP válido en cada inicio de sesión nuevo de una cuenta vinculada. Antes de completar MFA solo debe existir una sesión corta y restringida al desafío. Protege en servidor las páginas, Server Actions y API. Rota el identificador al autenticar, limita intentos y evita reutilizar el mismo TOTP, incluso en solicitudes simultáneas.
- Si existe `ADMIN_SECURITY_PIN` o `prepareAdminTotpQrWithPinAction()`, limita ese mecanismo a una vinculación controlada con la identidad ya verificada. Un PIN compartido nunca concede acceso al panel ni permite sustituir un factor activo. Si hay un bloqueo real, prepara la recuperación individual y auditable. No borres semillas ni desactives MFA en producción para probar el arreglo.

### 1.3 Vinculación, cambio y recuperación

Revisa `StaffAccount` en `lib/commerce/types.ts`, `prepareOrConfirmStaffTotpEnrollment()` en `lib/commerce/engine.ts` y `validateActiveStaffSession()` y `decryptTotpSecretAtRest()` en `lib/commerce/auth.ts`.

1. Separa `pendingTotpSecret`, `totpSecret` y `totpAuthenticatorEnrolled`. Vincula el pendiente al usuario, a la tienda y al desafío con caducidad. Abrir, cerrar o recargar el QR no altera el factor vigente. Confirma el nuevo código antes de activar el secreto mediante una transición atómica.
2. Protege las semillas con cifrado autenticado AES-256-GCM mediante bibliotecas mantenidas y claves versionadas por entorno. Si hay datos heredados protegidos con `ADMIN_SESSION_SECRET` o `JWT_SECRET`, permite lectura compatible solo con las llaves históricas autorizadas del mismo entorno. Migra a una clave dedicada sin perder accesos. Ante un error de descifrado, conserva la semilla y registra la incidencia.
3. Integra en `components/admin/AdminLoginGate.tsx` y **🔑 Mis accesos y 2FA** de `components/admin/EnterpriseAdminClient.tsx` un QR SVG local mediante `generateLocalQrSvgDataUri()` en `lib/commerce/qr-svg.ts` o equivalente. Usa **Samba Pet** como emisor. Ofrece **📲 Abrir en Microsoft Authenticator** cuando sea compatible y una alternativa manual Base32. No envíes `otpauth://` a servicios externos, registros, analítica ni cachés.
4. Entrega **ocho códigos personales de recuperación** de un solo uso, con prefijo `SPET-` y suficiente aleatoriedad. Muéstralos una vez, conserva solo verificadores seguros e invalida los anteriores al regenerarlos. Un código de recuperación debe conducir a un proceso restringido de revinculación. Verifica el nuevo factor antes de permitir acceso completo.
5. Para cambiar el factor exige reautenticación reciente o recuperación verificada. Revoca las sesiones afectadas, notifica al titular y conserva auditoría. Restablecer la contraseña no elimina el segundo factor.

**Aceptación.** Prueba por separado tres propietarios de prueba y un rol restringido. Comprueba QR abandonado, nueva vinculación, código inválido o repetido, recuperación, cambio de dispositivo, rotación de claves, reinicio y dos instancias. Suspender una cuenta debe revocar solo sus accesos. Distingue las pruebas con identidades controladas de la activación real de cada titular.

## Entrega 2 · Pedidos ausentes, recuperación y trazabilidad

En `lib/commerce/db.ts` revisa `normalizeHydratedState()`, `nextSequenceRef()`, la carga y escritura de estado, filtros administrativos, reportes y procesos de limpieza.

- Elimina cualquier regla que oculte o borre una venta por ser de **$5.000 COP o menos**, por correlativo, por antigüedad o por parecer una prueba. Si aparece el SKU heredado `TEST-MP-1500`, clasifica como prueba solo un pedido formado exclusivamente por ese SKU y con evidencia de prueba. Conserva los pedidos mixtos, los registros financieros y el historial de `ORDER_DELETED`. Evita borrados automáticos al leer datos.
- Protege las referencias históricas y nuevas contra colisiones, incluso después de restauraciones, archivados y compras simultáneas. Usa secuencias o garantías equivalentes de PostgreSQL. Conserva los códigos previos y el año efectivo de Colombia.
- Si hay un pedido reportado de Samba Pet y acceso autorizado, verifica en **solo lectura** la respuesta oficial de la pasarela, la referencia, el comercio, el entorno, el valor, la moneda, el pedido, el carrito, la bodega, los movimientos y su clasificación en `/admin`. Identifica en qué paso dejó de verse. Nunca inventes una asociación por cliente o importe.
- Prepara `scripts/verify-reported-order-readonly.mts` y `npm run audit:readonly-order` o sus equivalentes. Recibe los identificadores en tiempo de ejecución. Usa credenciales de lectura, enmascara datos y evita que abrir una vista dispare escrituras. Para una reparación histórica, entrega primero una previsualización del cambio y su reversión. No fuerces `paid`.
- Si no se reportó una venta real, usa este **ejemplo exclusivamente sintético**. En sandbox se aprueba por Wompi/PSE una bolsa de alimento de prueba por $58.900 COP, equivalentes a 5.890.000 centavos. Con 240 bolsas inicialmente disponibles, deben quedar 240 físicas, 239 disponibles y 1 comprometida antes del despacho, carrito `CONVERTED` y una sola venta en el panel. Repite el recorrido con Mercado Pago en un pedido de prueba independiente. No uses estos valores como catálogo ni stock inicial.

Guarda el diagnóstico en `plans/auditoria-samba-pet-admin-authenticator-carrito-pagos.md`, con referencias enmascaradas, evidencia antes y después y distinción entre pedido real, simulación y sandbox.

## Entrega 3 · Carrito, checkout, conciliación y despacho

### 3.1 Persistencia y aislamiento de pruebas

- Verifica que `TransactionalCommerceDB.withTransaction()` mantenga todas las operaciones locales en una misma transacción PostgreSQL. Permite hasta tres intentos totales con espera progresiva para errores transitorios recuperables. Si se desconoce el resultado del commit, comprueba primero la clave de idempotencia. Evita repetir cobros, correos o despachos.
- Con `usePostgres` activo, una caída de Neon debe detener las escrituras afectadas. Nunca pases silenciosamente a `/tmp`, memoria o JSON, ni reemplaces `singleton` con datos semilla. Demuestra persistencia tras reiniciar y visibilidad entre dos instancias.
- Separa `npm test` y la compilación de los datos reales. Intercepta `sendTransactionalEmail()` en `lib/commerce/email.ts` y los proveedores externos durante pruebas. Usa fixtures sintéticos y evita datos personales o identificadores de producción en código, pruebas, capturas y nuevos commits.

### 3.2 Alimentos por presentación, unidad, caja y kit

Revisa `validateCartLinesSharedComponentStock()`, `getVariantAvailableStock()`, `addToCartAction()` y `updateLineAction()` en `lib/commerce/engine.ts` y `app/actions/cart.ts`, además de `components/cart/CartProvider.tsx`.

- Identifica la referencia física, variante, peso neto, bodega y unidades por empaque. Para cajas que consumen bolsas, multiplica por `unitsPerPack`. Para kits, desglosa la lista de componentes físicos (BOM). Agrupa la demanda de todas las líneas por referencia y bodega antes de comparar existencias. Una presentación con inventario propio conserva su unidad real. Evita descontar simultáneamente una caja y su contenido.
- **Prueba de stock compartido.** Con 7 bolsas disponibles y una caja de prueba de 6, una caja más una bolsa es válida. Una caja más dos bolsas deben rechazarse sin guardar parcialmente el carrito. Repite con un kit que consuma la misma bolsa. Comprueba además dos compradores simultáneos sobre la última unidad.
- Mantén la actualización optimista en el cliente y reviértela ante un rechazo del servidor. No reserves por el simple hecho de agregar al carrito. En enlaces antiguos, recomendaciones, recompra y recuperación, bloquea presentaciones retiradas sin perder el historial. Si existen `ACC-001` o `ACC-001-CAJA20`, mantenlos fuera de venta. Revisa `KIT-001` y cualquier variante heredada antes de ofrecerla como alimento.
- Si el catálogo registra lote, vencimiento o cuarentena, excluye del disponible los lotes no aptos y conserva la trazabilidad hasta el despacho. Usa el peso real del empaque para el flete y el precio por kilo cuando esté documentado. No conviertas kilos en unidades sin una equivalencia confirmada.
- Respeta los precios y mínimos mayoristas establecidos. **Ser distribuidor** crea una solicitud y una cotización sin aceptar no genera venta, reserva, comisión ni alerta de pago. Si se acepta una cotización, conserva las condiciones autorizadas y revalida disponibilidad antes de crear el pedido.

### 3.3 Recuperación del carrito y checkout idempotente

1. En `saveCheckoutCartSessionAction()` y `upsertPersistentCartSession()` de `lib/commerce/abandoned-carts.ts` actualiza una sola sesión de `abandoned_carts` por carrito. Evita que escrituras atrasadas reviertan `CONVERTED`. Detén recordatorios tras la conversión y respeta el permiso de contacto.
2. En `lib/commerce/email.ts` revisa `signCartRecoveryToken()` y `verifyCartRecoveryTokenSignature()`. Usa un token opaco firmado de cuatro segmentos con TTL, sin datos personales en `/cart?recover=...`. Verifica firma, caducidad, ámbito y estado. `restoreAbandonedCartByToken()` debe deduplicar líneas, recalcular precios y ajustar cantidades a las existencias compartidas vigentes, explicando los cambios al usuario.
3. En `submitCheckoutOrderAction()` de `app/actions/commerce.ts` y `createCheckoutOrder()` recalcula productos, descuentos, impuestos aplicables, flete y cobro exigible con las reglas reales de Samba Pet. Distingue pago completo, anticipo de envío y saldo contraentrega. Aplica envío gratis únicamente si la configuración propia lo autoriza.
4. Vincula `checkoutIdempotencyKey` a la tienda, sesión y `checkoutPayloadHash` del contenido normalizado, incluida la modalidad. Un reintento idéntico recupera el mismo pedido. La misma clave con contenido diferente devuelve `409`. Persiste `CheckoutDraftSnapshot` con líneas, equivalencias, precios, descuentos, flete, método, saldo y bodega.
5. Bloquea filas en orden estable con `SELECT … FOR UPDATE` o garantía equivalente. Revalida stock y cupones bajo bloqueo. Persiste de forma atómica cliente, pedido `pending_payment`, intento, reserva temporal de 30 minutos y detalle. Genera `ORD-AAAA-…`, `WMP-AAAA-…` y `MP-AAAA-…` con año dinámico. Un fallo parcial debe revertir toda la operación local.
6. Mantén las llamadas externas de `createPaymentGatewaySession()` fuera de los bloqueos SQL. Ante un corte, conserva el borrador y comprueba la sesión previa antes de reintentar. No dejes dos reservas ni dos sesiones cobrables para el mismo intento.

### 3.4 Una sola conciliación para tres canales

Revisa `lib/commerce/payments.ts` y `lib/commerce/engine.ts`. Centraliza el resultado en `validateAuthoritativeOrderPayment()`, `processAuthoritativePaymentTransition()` y `confirmOrderPaymentInternal()` o equivalentes. Consulta el recurso oficial desde el servidor. Valida proveedor, cuenta receptora, ambiente, referencia, ID, COP, importe exacto y estado vigente. Wompi usa `amount_in_cents` y Mercado Pago Payments usa `transaction_amount`. Normaliza con aritmética decimal exacta. El monto esperado es el del cobro acordado en esa etapa. Aplica el pago únicamente con aprobación oficial vigente (`APPROVED` en Wompi o `approved` en Mercado Pago Payments) y captura confirmada cuando proceda.

**Canal 1 · Notificaciones firmadas.** En `app/api/v1/webhooks/payments/route.ts`, valida Wompi con SHA-256 según `signature.properties` en el orden recibido, los valores de `data`, `timestamp` y `WOMPI_EVENTS_SECRET`. Para Mercado Pago revisa `verifyMercadoPagoSignature()` según el producto integrado. Verifica el manifiesto HMAC-SHA256 con `x-signature`, `x-request-id`, `ts` y `data.id` de la URL según el contrato oficial. Contrasta con el cuerpo. No apliques firmas inválidas. Persiste el evento válido y la tarea recuperable antes de responder éxito. Devuelve `503` si falla la persistencia. Un reenvío debe poder retomar un evento guardado que quedó incompleto.

**Canal 2 · Retorno y rastreo.** En `app/rastrear/page.tsx` y `searchPublicOrderTrackingAction()` acepta `?id=...` de Wompi y `?payment_id=...` de Mercado Pago aunque falte `orden`. Valida formato, consulta solo el pago solicitado, rechaza identificadores contradictorios y evita sincronizaciones globales desde una ruta pública. Para mostrar datos privados exige autorización independiente mediante token válido o el mecanismo de guía y contacto verificado del proyecto. Mientras el resultado sea incierto, muestra «Estamos verificando tu pago. Evita pagar de nuevo mientras lo confirmamos».

**Canal 3 · Automatización y seguimiento.** Integra `syncPendingWompiOrdersFromApi()` y `syncPendingMercadoPagoOrdersFromApi()` en `runSafeProductionReconciliationWorkflows()`, `lib/commerce/automation.ts`, `app/api/v1/automation/run/route.ts` y `vercel.json`. Comprueba que el trabajo se ejecute con el panel cerrado. Autentica con un secreto de servidor configurado, por ejemplo `CRON_SECRET` o `AUTOMATION_CRON_SECRET`, mediante Bearer. Si falta, deniega la ejecución. No generes guías ficticias.

- Usa `tryAcquirePostgresDistributedLease()` con vencimiento y agrupa solicitudes simultáneas. Pagina en ventanas solapadas, limita lotes y usa `fetchWithGatewayRetry()` con espera progresiva ante 429 o fallos temporales. No avances `cursorIso` sobre un lote fallido. Si falla una pasarela, procesa la otra.
- Conserva **Sincronizar Wompi / MP**, la actualización al abrir el admin y el refresco cada 25 segundos con la pestaña visible, sin multiplicar consultas por usuario. Muestra por proveedor fecha del último éxito, pendientes, incidencias y errores. Confirma qué búsquedas admite la cuenta. Cuando no haya ID ni búsqueda fiable, deja el caso visible para conciliación.
- Separa las llamadas de red de la transacción que aplica el pago. Dentro de esa transacción vuelve a comprobar el estado, registra el cobro y sus movimientos, actualiza pedido y carrito, compromete el inventario y deja lista la notificación duradera. El envío al dispositivo se realiza después del commit.

### 3.5 Reglas financieras, inventario y guías

Prepara una migración propia equivalente a `payments_multi_attempt_and_sync_leases` si aún no existe. Revisa `ADDITIVE_PAYMENTS_MIGRATION_DDL` y cualquier `UNIQUE(reference)` sobre las transacciones externas. Antes de cambiar restricciones inspecciona duplicados y conserva referencias locales inequívocas. Distingue los intentos externos mediante `uidx_payments_provider_env_merchant_extid` o equivalente por proveedor, ambiente, comercio e ID externo, con aislamiento de tienda. Añade protección independiente para aplicar una sola vez cada efecto comercial.

| Situación | Resultado que debes demostrar |
|---|---|
| Primer ID `DECLINED` y segundo `APPROVED` con la misma referencia | Ambos intentos se conservan. El pedido tiene una única venta y un único compromiso de inventario. |
| Aprobación repetida o rechazo anterior que llega tarde | Sin duplicar venta, movimientos, conversión, correo ni alerta. El rechazo antiguo no degrada el pago confirmado. |
| Segundo cobro aprobado distinto para el mismo saldo | Registra el excedente como `DUPLICATE_SURPLUS_HOLD` y la incidencia `DUPLICATE_APPROVED_CHARGE`. No dupliques despacho ni reembolses automáticamente. |
| Anulación (`VOIDED`), reembolso parcial o total y contracargo | Registra movimientos propios y conserva la trazabilidad. Limita el acumulado reembolsado al monto elegible. Reingresa alimentos a inventario solo según inspección y política vigente. |
| Pago sin borrador | Recupera únicamente con evidencia local completa y unívoca y pago oficial verificado. Si falta, crea `UNMATCHED_EXTERNAL_PAYMENT` en `paymentIncidents` y bloquea despacho. |
| Reserva vencida y pago tardío | Libera la reserva impaga una sola vez. Al aprobarse el pago, revalida todo el stock bajo bloqueo. Si se agotó, registra el pago, marca «Pagado sin stock», alerta y bloquea la guía. |
| Cruce de `SANDBOX` y `PRODUCTION` o de dos comercios | Bloquea la aplicación en ambas direcciones. Conserva el diagnóstico enmascarado. |
| Anticipo de envío contraentrega | Informa cuánto se recibió y cuánto falta. Evita registrar el valor total como recaudado o emitir una alerta de venta totalmente pagada. |

En `components/admin/AdminInventorySection.tsx` verifica por referencia y bodega que **existencias = disponibles + reservadas + comprometidas + no disponibles**. Calcula `noDisponibles = damaged + qualityControl + safetyStock` sin contabilizar dos veces una bolsa.

| Estado de una bolsa | Existencias | Disponibles | Reservadas | Comprometidas | No disponibles |
|---|---:|---:|---:|---:|---:|
| En el carrito | 1 | 1 | 0 | 0 | 0 |
| Checkout confirmado, pago pendiente | 1 | 0 | 1 | 0 | 0 |
| Pago confirmado | 1 | 0 | 0 | 1 | 0 |
| Despacho registrado | 0 | 0 | 0 | 0 | 0 |

En `createShipmentForOrder()` impide usar la misma guía de una transportadora para dos pedidos incompatibles. Registrar el despacho descuenta una vez. Editar una guía o reimprimir un rótulo no descuenta de nuevo. Comprueba kardex, rastreo, ficha del pedido, indicadores y reportes. En `EnterpriseAdminClient.tsx` calcula **Hoy**, **Últimos 7 días** y **Últimos 30 días** con cortes a medianoche de `America/Bogota`, además del histórico completo.

## Entrega 4 · Aplicación instalable Samba Pet Admin

1. Implementa la PWA administrativa en `app/admin/layout.tsx`, `app/admin/manifest.webmanifest/route.ts` y `app/admin/sw.js/route.ts` o equivalentes. Define `name: "Samba Pet Admin"`, `start_url: "/admin"`, `scope: "/admin"`, `display: "standalone"` y un identificador estable propio. Incluye iconos adecuados para iPhone y Android, con el logo y colores oficiales. Si faltan archivos de marca, limita los marcadores provisionales a la vista previa.
2. Configura manifest y Service Worker bajo HTTPS. Comprueba en navegador qué rutas controlan, incluidos `/admin` y los detalles de pedidos. Evita controlar la tienda pública y las API de clientes. Ajusta en `next.config.ts` o equivalente las directivas `worker-src 'self'` y `manifest-src 'self'` sin relajar el resto de la política de seguridad.
3. Evita almacenar en caché páginas privadas, datos de clientes, respuestas administrativas, sesiones, QR o credenciales. Si el teléfono no tiene conexión, informa que no se puede verificar el pedido. El contenido de una notificación nunca autoriza un despacho.
4. Gestiona los eventos `push` y `notificationclick`. Al tocar el aviso, reutiliza la ventana disponible o abre `/admin/orders/[id]` en el mismo origen. Si la sesión venció, solicita acceso con Microsoft Authenticator y regresa al destino interno una vez autorizado. Verifica siempre rol, tienda y bodega.
5. Comprueba instalación y apertura desde el icono en iPhone y Android. Solicita permiso de notificación solo tras una acción explícita. Ofrece instrucciones si el permiso fue denegado, si se requiere instalar la app o si el dispositivo no es compatible.

## Entrega 5 · Avisos de venta de Wompi y Mercado Pago

### 5.1 Configuración de Web Push

Implementa o revisa `lib/commerce/web-push.ts` mediante una biblioteca mantenida de Web Push. Usa cifrado de carga RFC 8291 con `aes128gcm`, ECDH P-256 y HKDF-SHA-256, y autenticación VAPID RFC 8292 con ES256. Delega la codificación de firma compatible con JWS (IEEE P1363) a la biblioteca. Configura para ventas `TTL: 86400` y `Urgency: high` como política del proyecto. Verifica los destinos reales de las suscripciones de Apple y Google, incluidos `web.push.apple.com` y `fcm.googleapis.com` cuando correspondan.

- Valida suscripciones y destinos antes de usarlos. Limita las solicitudes HTTPS a servicios push reconocidos, evita redirecciones inseguras, redes privadas y destinos internos. Trata los endpoints y las claves de suscripción como información confidencial.
- Prepara `scripts/generate-vapid-keys.mts` y `npm run push:generate-vapid` o equivalentes. Documenta nombres y ejemplos vacíos en `.env.example`. Expón al navegador únicamente la clave pública. Guarda la privada y el contacto VAPID en configuración segura del servidor por entorno. No imprimas claves privadas ni las incluyas en Git.
- Revisa `ensureAdminVapidCredentials()` para que las instancias usen la misma identidad de envío después de reinicios y despliegues. Si está previsto un respaldo en Neon, protégelo con AES-256-GCM y una clave externa a la base. No generes llaves nuevas por arranque ni sustituyas las actuales sin un proceso de rotación y renovación de suscripciones.

### 5.2 Una alerta por venta y dispositivo autorizado

Crea una migración propia equivalente a `admin_web_push_pwa` si aún no existe. Revisa `ADDITIVE_WEB_PUSH_MIGRATION_DDL`, `admin_push_subscriptions` y `admin_push_deliveries`. Asocia cada suscripción a usuario, tienda, entorno y dispositivo. Evita suscripciones duplicadas al volver a activar el mismo iPhone.

- Registra un evento duradero en la misma transacción que confirma el cobro. Procesa su entrega en segundo plano después del commit, incluso con el panel cerrado. Impón `UNIQUE (dedupe_key)` para una alerta lógica por tienda, entorno, pedido, evento y dispositivo. Usa una etiqueta estable en el dispositivo para reducir avisos repetidos ante reintentos.
- Comprueba permisos y preferencias inmediatamente antes del envío. Revoca suscripciones al suspender un usuario, quitar el permiso o desvincular el celular. Retira endpoints inválidos ante 404 o 410 y reintenta fallos temporales con espera exponencial y límite. Evita que un fallo push revierta el pago o bloquee otro dispositivo.
- Distingue pendiente, aceptada por el servicio push, fallida y abierta cuando exista evidencia. Una respuesta del proveedor no demuestra que el usuario vio el aviso. Mantén una bitácora de entregas y errores enmascarada.
- Muestra logo propio, título, alimento y presentación, cantidad, método, referencia interna y valor efectivamente recibido en COP si está permitido. No incluyas nombre del comprador, teléfono, dirección, documento, llaves ni tokens de acceso. Con **Ocultar importes** activo, omite el importe del contenido enviado al dispositivo y muéstralo solo dentro del pedido autorizado.

**Ejemplos de prueba con datos ficticios**

> **Samba Pet Admin · Nueva venta confirmada**  
> 1 bolsa de alimento para perros · 2 kg  
> $58.900 COP recibidos · Wompi · PSE  
> Pedido de prueba 001 · Ver pedido

> **Samba Pet Admin · Anticipo de envío recibido**  
> 1 caja de alimento · 6 bolsas  
> $12.000 COP de envío · Mercado Pago  
> Productos pendientes de recaudo · Ver pedido

> **Samba Pet Admin · Nueva venta confirmada**  
> Abre el pedido para consultar los detalles.

El tercer formato corresponde al modo privado. Los importes, presentaciones y cantidades de estos ejemplos nunca deben convertirse en valores fijos. En pagos pendientes, rechazados, solicitudes de distribución o cotizaciones sin aceptar, no envíes «Nueva venta confirmada».

### 5.3 Configuración desde el celular

En `components/admin/AdminNotificationsSection.tsx` crea o completa **Configuración → 🔔 Notificaciones**. Desde `EnterpriseAdminClient.tsx` añade accesos directos en la barra superior, Inicio y la parte superior de Configuración. Conserva la navegación móvil existente.

Permite **Activar en este dispositivo**, **Desactivar**, **Enviar prueba**, ver dispositivos, revocar de forma remota, seleccionar tipos de alerta, ocultar importes y consultar entregas y errores según permisos. Si todavía no hay suscripción, el botón de prueba debe iniciar la solicitud de permiso con el toque del usuario y enviar una prueba identificada tras la aceptación. Respeta una denegación previa.

Documenta el recorrido para el equipo de ventas. En iPhone con iOS 16.4 o posterior, abrir el dominio verificado de Samba Pet en Safari, entrar a `/admin`, seleccionar **Compartir → Agregar a Inicio**, activar **Abrir como app web** si aparece y abrir el icono. Tras iniciar sesión, habilitar notificaciones, aceptar el permiso y enviar una prueba. En Android documenta la instalación desde el navegador compatible y el mismo flujo de autorización. Comprueba el resultado con la aplicación cerrada y el teléfono bloqueado.

## Pruebas obligatorias y entrega al propietario

Usa `tests/enterprise-commerce.test.mts` y `tests/postgres-production-verification.test.mts` como puntos de referencia si existen. Conserva la cobertura equivalente a los subtests 36 a 39 y las fases 18 y 19, sin depender de su numeración. Ejecuta la integración contra PostgreSQL **aislado** y mantén toda verificación de producción separada y de solo lectura.

| Bloque | Evidencia mínima para aprobar |
|---|---|
| Acceso | Los tres propietarios de prueba completan su MFA individual. Un QR no confirmado, un reinicio y un segundo despliegue conservan el factor activo. Un usuario restringido mantiene su rol. |
| Historial | Pedidos válidos de $1.500, $5.000 y $5.001, un caso mixto y una prueba aislada. Guarda, reinicia, vuelve a consultar y compara el admin con PostgreSQL. |
| Transacciones | Ejecuta los doce escenarios de abajo con estado inicial, entrada, resultado esperado, resultado observado y evidencia. |
| PWA | Instalación, inicio independiente, reanudación segura del pedido, alcance del worker, caché privada vacía y regresión de la tienda pública. |
| Notificaciones | Prueba ambos proveedores, dos dispositivos, permisos concedidos y denegados, modo privado, sincronización, reintento, revocación, sesión vencida y pulsación. Distingue emulación, respuesta del servicio y comprobación física en iPhone y Android. |

### Doce escenarios del flujo comercial

1. Dos instancias y un reinicio ven los mismos pedidos e inventario. Una interrupción transitoria no reemplaza los datos por una base vacía.
2. Una bolsa, una caja y un kit comparten componentes. Al exceder el stock, se revierte el cambio optimista.
3. Dos compradores disputan la última unidad. Solo uno obtiene la reserva. No hay existencias negativas.
4. Un enlace vencido no restaura el carrito. Un enlace válido no duplica líneas ni recupera productos retirados. Una escritura tardía no revierte `CONVERTED`.
5. Doble toque y corte al crear la sesión de pago. Un único pedido y reserva. La clave repetida con otro contenido devuelve `409`.
6. Una compra Wompi y otra Mercado Pago coinciden en monto y moneda entre checkout, proveedor y panel. Firma, cuenta, entorno, referencia o valor incorrectos no acreditan el pedido.
7. Llegan simultáneamente webhook, retorno sin `orden`, cron y sincronización manual. Repite diez veces. Se mantiene una venta, un compromiso por unidad y una alerta lógica por dispositivo autorizado.
8. Primer intento rechazado, segundo aprobado con la misma referencia y eventos fuera de orden. Se conserva el historial correcto. Un cobro extra queda retenido como incidencia.
9. Cliente y panel cerrados, webhook demorado, error 429 y fallo a mitad de página. La tarea retoma el lote sin perder pagos y continúa con la otra pasarela.
10. Pago tardío con y sin stock, pago sin borrador y anticipo contraentrega. Comprueba los estados, las incidencias, el saldo y los bloqueos de despacho.
11. Guía duplicada, edición, reimpresión, devolución parcial, reembolso repetido y contracargo. Cuadra movimientos, límites, existencias e importes.
12. Recorre venta minorista, cotización y venta mayorista autorizada, recompra y cortes horarios en Colombia. Verifica que ninguna otra tienda reciba datos, cobros, mensajes ni notificaciones.

### Cierre

- Ejecuta `npm test`, `npm run lint`, `npm run build` y los scripts existentes de tipos, integración y E2E. Si el proyecto usa otro gestor, usa sus equivalentes y repórtalos. Corrige las causas de los fallos y vuelve a ejecutar. No debilites las pruebas para cambiar el resultado.
- Documenta las migraciones con nombres y fechas propios de Samba Pet, comprobación de integridad y reversión sin pérdida de ventas. Revisa el diff final y la ausencia de secretos. Entrega una vista previa verificable. Publica en `main` o en producción solo si existe autorización para este proyecto y todos los controles críticos están aprobados. En ese caso, verifica SHA activo, dominio, tareas y recepción de eventos con evidencia de ese despliegue.
- Actualiza `plans/auditoria-samba-pet-admin-authenticator-carrito-pagos.md` y genera `plans/resumen-cambios-samba-pet-AAAA-MM-DD.md` con la fecha real en Colombia. Resume las cinco entregas, causa raíz, archivos, migraciones, instrucciones del iPhone, variables necesarias por nombre, pruebas, riesgos y reversión. Incluye únicamente commits, conteos y enlaces que hayas comprobado.
- Devuelve en español una tabla de **entrega, hallazgo, corrección, prueba, evidencia y estado**. Usa `APROBADO`, `FALLÓ` o `NO VERIFICADO`. Indica por separado si el cambio fue implementado, probado en local, verificado en vista previa, observado en un teléfono físico y desplegado en producción. Si falta acceso a una pasarela o a un dispositivo real, especifica la comprobación pendiente y termina el resto del trabajo.

**Criterio de cierre.** Sigue una venta de alimento desde el carrito hasta la alerta en el celular y el despacho. Demuestra que el cobro, la cantidad física, la referencia del pedido y los permisos coinciden en todo el recorrido. Nunca presentes una simulación como venta real ni una compilación exitosa como prueba de recepción en el iPhone.
