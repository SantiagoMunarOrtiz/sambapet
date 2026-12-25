# Plan y Diagnóstico Base · Samba Pet: Tienda (5 s), Rendimiento Web y Avisos Multi-Equipo

**Fecha en Colombia (`America/Bogota`):** `2026-12-24`  
**Árbol de trabajo:** `sambapet-main` (Next.js `16.4.6` Turbopack · React `19.3.0` · TypeScript `5` · Neon PostgreSQL aislado en pruebas `NODE_TEST_CONTEXT`).

---

## 1. Diagnóstico Inicial Antes de Editar (Medido en Código vs. Pendiente de Medir en Navegador Local)

| # | Problema Principal | Ruta(s) Afectadas | Evidencia Medida en Código | Componente Responsable | Clasificación |
|---|---|---|---|---|---|
| **1** | **Avisos y pruebas Web Push enviados a un solo equipo y sobrescritura entre instalaciones de la misma cuenta** | `/admin` (`?section=notifications`) | 1) `cfg.subscriptions.find(s => s.staffId === currentUserId && s.active)` selecciona solo la primera fila del usuario.<br>2) `handleSendTestClick` envía un único `targetSubId` y fuerza suscripción local si se pulsa desde un PC sin permiso local.<br>3) `upsertAdminPushSubscription` agrupa por `deviceLabel + uaFingerprint`, sobrescribiendo un primer iPhone cuando la misma cuenta activa un segundo iPhone con etiqueta por defecto.<br>4) `dispatchPendingAdminPushAlerts` procesa en serie sin lease por entrega, sin leer `Retry-After` en `429` y sin separar `401/403` (configuración) de `404/410` (suscripción inválida). | `components/admin/AdminNotificationsSection.tsx` · `lib/commerce/web-push.ts` · `app/actions/commerce.ts` | **Medido en código** |
| **2** | **Fricción en compra de 5 segundos, ruido visual alrededor del precio y pérdida de variante/scroll al abrir Reseñas** | `/`, `/products`, `/products/[handle]`, `/distribuidores` | 1) `openReviewsPanel()` navega a `/#reviews` e ignora `productHandle`, perdiendo variante seleccionada, foco y scroll en vez de abrir panel lateral (escritorio) / inferior (móvil) con filtro por alimento y mensaje `«Aún no hay reseñas de este producto»` cuando hay 0.<br>2) `INITIAL_SEEDED_REVIEWS` marca `verifiedPurchase: true` sin pedido entregado vinculado.<br>3) Selector **Encuentra su alimento** carece de vista de `0` coincidencias y tabla comparativa limpia.<br>4) Portada y ficha juntan marquesina animada, contador cada segundo, estrellas duplicadas y múltiples etiquetas de bono; textos CTA no distinguen bolsa/caja/kit/recompra (`«Agregar bolsa al carrito»`, `«Agregar caja al carrito»`, `«Ver qué incluye»`, `«Volver a comprar»`, `«Solicitar cotización»`), y la barra fija inferior no se oculta cuando el CTA principal es visible, hay diálogo abierto o aviso de cookies.<br>5) `submitB2BInquiryAction` carece de deduplicación idempotente ante doble toque. | `components/storefront/SambaPetExperienceProvider.tsx` · `components/image-sequence/ImageSequence.tsx` · `components/products/ProductDetailInteractive.tsx` · `components/products/ProductCard.tsx` · `app/actions/contact.ts` | **Medido en código** |
| **3** | **Re-renders globales cada 1 s, animaciones CSS infinitas fuera de vista y carga temprana de videos secundarios** | `/`, `/products/[handle]` | 1) `window.setInterval(..., 1000)` en `ImageSequence.tsx` y `ProductDetailInteractive.tsx` re-renderiza componentes completos cada segundo.<br>2) `.animate-samba-marquee` y `.animate-samba-edge-pulse` corren infinitamente en `app/globals.css`.<br>3) Videos secundarios en `BrandFilmSection.tsx` y `ManufacturingSection.tsx` montan `src` de inmediato y no escuchan `visibilitychange`.<br>4) Métricas de laboratorio en navegador headless (`360×800`, `390×844`, `1280×720`, `1440×900`, CPU 4× y red móvil simulada) quedan listas para capturarse sobre compilación local `next start` antes y después de editar componentes. | `components/image-sequence/ImageSequence.tsx` · `components/ui/MobileShippingMarquee.tsx` · `components/sections/BrandFilmSection.tsx` · `components/sections/ManufacturingSection.tsx` · `app/globals.css` | **Medido en código / Medición de navegador local en Paso 1 de Code** |

---

## 2. Arquitectura Objetivo de Reparto Multi-Equipo y Flujo de Compra

```mermaid
flowchart TD
  A[Comprador en Tienda Publica] --> B[Reconocimiento en 5s: Foto Real + Presentacion + Peso + Precio COP + $/kg]
  B --> C[Tres Accesos Claros]
  C --> C1[Encuentra su alimento: Selector 2 pasos con 0, 1 o varias coincidencias]
  C --> C2[Resenas: Panel lateral o inferior sin perder variante ni foco]
  C --> C3[Ser distribuidor: Formulario idempotente sin venta ni alerta de pago]
  B --> D[Carrito y Checkout Idempotente con Stock Fisico Compartido]
  D --> E[Pago Confirmado Oficial Wompi o Mercado Pago]
  E --> F[Transaccion ACID: 1 Venta + 1 Compromiso + N Entregas Push por Instalacion Elegible]
  F --> G[Despachador Post-Commit con Concurrencia Limitada y Lease por Entrega]
  G --> H1[iPhone Instalacion 1: 201 Aceptado por APNs]
  G --> H2[iPhone Instalacion 2 misma cuenta: 201 Aceptado por APNs]
  G --> H3[Android Ventas: 429 Retry-After -> Reintento Programado]
  G --> H4[Suscripcion 410 -> Retiro solo de esa instalacion]
```

---

## 3. Secuencia de Ejecución en Modo Code

1. **Línea Base Reproducible Local (`next build` + `next start` aislado):**
   - Levantar vista previa local de producción en puerto aislado con base sintética de pruebas.
   - Ejecutar script reproducible de medición y capturas antes de editar (`360×800`, `390×844`, `1280×720`, `1440×900`, primera visita con aviso de cookies, tras cerrarlo, menú, cambio de presentación, teclado abierto, reposo/scroll, CPU 4× y móvil simulado).
2. **Parte 1 · Simplificación de Compra en 5 Segundos y Tres Accesos:**
   - **Encuentra su alimento** en 2 pasos conectado a datos reales con manejo de `0`, `1` y varias coincidencias (comparación lado a lado).
   - **Reseñas** en panel lateral (escritorio) / hoja inferior (móvil) reutilizado por el acceso flotante, filtrado por alimento en PDP, verificadas solo con compra entregada real, estado vacío `«Aún no hay reseñas de este producto»` y restauración exacta de foco, scroll y variante al cerrar.
   - **Ser distribuidor** con llave de idempotencia contra doble toque, mostrando `«Solicitud recibida»` únicamente tras confirmación del servidor (cero ventas, cero reservas, cero alertas de pago).
   - Portada, catálogo y PDP limpios (sin cintas animadas, sin temporizadores de 1 s, sin estrellas/promos duplicadas), sincronización URL `?sku=` + atrás/recarga, desglose comercial vs bolsas físicas vs peso neto + `$/kg` + ahorro válido, textos CTA exactos (`«Agregar bolsa al carrito»`, `«Agregar caja al carrito»`, `«Ver qué incluye»` → `«Agregar al carrito»`, `«Elegir presentación»`, `«Volver a comprar»`, `«Solicitar cotización»`, `«Comprar ahora»`) y ocultamiento automático de la barra fija móvil cuando se ve el CTA principal, hay diálogo abierto o banner de cookies.
3. **Parte 2 · Rendimiento Web y Experimentos Controlados:**
   - Eliminar `setInterval(..., 1000)` globales y animaciones CSS infinitas (`.animate-samba-marquee`, `.animate-samba-edge-pulse`), reemplazándolos por estados de interacción estáticos y limpios.
   - Diferir `src` de videos secundarios hasta cercanía real (`IntersectionObserver`) o clic explícito, pausar al salir de pantalla y en `visibilitychange`, evitar redescargas al volver y ofrecer portada estática inmediata en equipos lentos / `prefers-reduced-motion`.
   - Reservar dimensiones de imágenes, priorizar imagen LCP y limpiar observadores/listeners.
4. **Parte 3 · Samba Pet Admin «Probar en todos (N)» y Reparto Multi-Equipo Garantizado:**
   - Identificación por instalación estable (`installationId` + `endpoint` único) para que activar o renovar un equipo jamás sobrescriba otro celular o navegador de la misma cuenta.
   - Separar claramente: **Activar en este dispositivo**, **Renovar**, **Desactivar**, **Probar solo en este equipo** (por fila, validando ID sin elegir otra si caducó/revocó) y **Probar en todos (N)** / **Probar en mis equipos (N)** (calculado en servidor por permisos, tienda, entorno, bodega y preferencias, funcionando incluso desde un PC sin suscripción local, con `batchId`, idempotencia ante doble toque, payload `«PRUEBA · Samba Pet Admin»` / `«Venta simulada de alimento para perros · Sin cobro»` sin efectos comerciales y resumen detallado por alias y exclusiones permitidas).
   - Despachador concurrente limitado (p. ej. límite 4) con reclamación atómica por entrega (`claimedBy` / `claimedUntil`) para evitar doble envío entre trabajadores, soporte de `Retry-After`, distinción `404/410` (retiro individual) vs `401/403` (alerta de configuración sin revocar) vs `timeout` (estado incierto), y formatos dinámicos exactos para **Nueva venta confirmada**, **Anticipo de envío recibido** y modo privado **Ocultar importes**.
5. **Parte 4 · Automatización de los 15 Escenarios, Re-Medición Antes/Después y Vista Previa Local:**
   - Automatizar los 15 escenarios de la tabla en suite reproducible + navegador local, repetir experimentos de rendimiento y capturas en los 4 tamaños, ejecutar `npx tsc --noEmit`, `npm test`, `npm run lint` y `npm run build`, y entregar URL de vista previa local, comparativa antes/después, resultados de lotes individual/colectivo y guía breve para el equipo de ventas deteniéndose antes de publicar a producción.
