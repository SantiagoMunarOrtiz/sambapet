# Plan Maestro de Arquitectura e Implementación — VIDECOL (Actualización Integral)

## 1. Aislamiento de Contenido por Vista, Producto y Línea de Negocio
- **Separación Estricta (`WATER_FILTERS` vs. `ECOLOGICAL_PRODUCTS`)**:
  - En [`app/products/page.tsx`](app/products/page.tsx:1), [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:1), [`app/collections/[handle]/page.tsx`](app/collections/[handle]/page.tsx:1) y [`app/search/page.tsx`](app/search/page.tsx:1), cada vista muestra exclusivamente los productos, descripciones técnicas, acordeones, stock, recomendaciones y reseñas correspondientes a la línea o categoría activa.
  - Las páginas de **Bolsas biodegradables** (`ECO-004`), **Vasos** (`ECO-001`), **Contenedores** (`ECO-002`) y **Cubiertos** (`ECO-003`) cargan sus fichas técnicas ecológicas, stock real, recomendaciones de la línea ecológica y reseñas propias.
  - Los resúmenes de calificación y conteos de reseñas se calculan dinámicamente a partir de las reseñas publicadas de cada producto en la base de datos transaccional.

## 2. Separación de "Reseñas" (`/resenas`) y "Ser Distribuidores" (`/distribuidores`)
- **Navegación Clarificada (Sin "Contacto B2B")**:
  - Se elimina por completo `"Contacto B2B"` / `"Contactos"` y se dejan dos secciones/páginas independientes en la barra de navegación:
    1. **`"Reseñas"` (`/resenas`)**: Página dedicada **exclusivamente** a mostrar las reseñas de clientes (tarjetas de reseñas, filtro por producto/categoría/línea de negocio incluyendo bolsas y compostables, resumen de calificación real y formulario post-entrega). En esta vista solo se ven las reseñas.
    2. **`"Ser Distribuidores"` (`/distribuidores` y sección rediseñada)**: Reemplaza a `"Contacto B2B"` con un diseño moderno de alto impacto visual para aliados comerciales, distribuidores autorizados y mayoristas de las dos líneas de negocio de VIDECOL (`Filtros de agua` y `Productos ecológicos 100% compostables`), con beneficios por escala, catálogo mayorista y postulación directa.
- **Reseñas Auténticas y Verificación de Compra Real**:
  - Se elimina la exposición pública de testimonios inventados o calificaciones artificiales: el sistema utiliza únicamente reseñas auténticas suministradas por el comercio o enviadas por compradores reales post-entrega (`commerceDb.reviews`).
  - La insignia `"Compra verificada"` solo se asigna cuando existe una orden real pagada/entregada en `db.orders` que coincide con el pedido/correo y contiene el producto reseñado.
  - **Moderación e Importación en `/admin`**: Los administradores pueden moderar (`Publicar`, `Rechazar`, `Eliminar`) e importar reseñas auténticas (tanto positivas como críticas legítimas) para filtros, cartuchos, bolsas y productos compostables.

## 3. Identidad de Marca VIDECOL y Nuevo Logo (`logo-videcol.png`)
- **Activo Oficial**: Se incorpora `logo-videcol.png` en `public/brand/logo-videcol.png` y `public/logo-videcol.png`.
- **Unificación de Marca**: Se actualiza **VIDECOL** (`VIDECOL PRODUCTOS ECOLÓGICOS SAS`) en `Header`, `Footer`, `Checkout`, `Confirmación de Pedido`, `Rastreo`, plantillas de correo transaccional y metadatos SEO/OpenGraph, manteniendo los nombres reales de fabricante (`Geyser Euro`, `Aragon`) en las especificaciones técnicas de filtración.

## 4. Rediseño del Checkout Móvil (`320px`, `375px`, `390px`, `430px` y Escritorio)
- Diseño de una sola columna en móvil con resumen de pedido desplegable arriba, autocompletado nativo, teclados móviles adecuados (`tel`, `email`, `numeric`), tamaño de fuente `>= 16px`, validación en línea en español y persistencia del formulario en `sessionStorage` ante errores o redirecciones.
- El botón flotante de WhatsApp se oculta automáticamente en `/checkout` y `/admin` para no obstruir jamás los controles ni la barra inferior de pago.
- Desglose transparente de: Subtotal productos, Descuentos, Impuestos aplicables (IVA), Envío, **Valor a pagar ahora** y **Saldo pendiente al recibir**.

## 5. Todo Envío que No Sea Contra Entrega es Gratis (`$0 COP`)
- **Regla Universal para Todo Pedido que No Sea Contra Entrega (`WOMPI`, `MERCADO_PAGO`, `MANUAL_TRANSFER`)**:
  - Todo envío cuyo método de pago **no sea Contra Entrega** tiene cobro de envío al cliente de **`$0 COP` ("Envío gratis")** en el servidor ([`createCheckoutOrder`](lib/commerce/engine.ts:1578) y [`createShipmentForOrder`](lib/commerce/engine.ts:3047)), sin importar el monto del carrito ni la ciudad de destino en Colombia.
  - En [`app/checkout/page.tsx`](app/checkout/page.tsx:711), [`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:325), [`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx:140), [`components/products/ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:124) y [`app/policies/[handle]/page.tsx`](app/policies/[handle]/page.tsx:46), se muestra explícitamente **"Todo envío que no sea Contra Entrega es GRATIS ($0 COP)"**.
  - El costo real de la transportadora se conserva internamente (`internalCarrierCostCop`) para el cálculo exacto de costos y margen de contribución en `/admin`.
- **Para pedidos Contra Entrega (`CASH_ON_DELIVERY`)**:
  - Se calcula y muestra explícitamente el valor del envío antes de confirmar, recalculando el total al instante cuando el cliente cambia de método de pago.

## 6. Contra Entrega con Controles para Pedidos Rechazados (Coordinadora)
- **A. Confirmación de Pedido**: Validación de dirección y celular colombiano, estado `"Esperando confirmación"` (`AWAITING_CONFIRMATION`) y confirmación manual por administrador (mostrando explícitamente cuando la integración automática de mensajería no está configurada).
- **B. Pago Anticipado Opcional del Envío (`"Paga el envío ahora y los productos al recibir"`)**:
  - Cobra únicamente el valor del envío en línea a través de la pasarela existente.
  - Registra el pedido como pago parcial (`partially_paid` / `PARTIALLY_PAID_SHIPPING`) y calcula exactamente el saldo restante de productos a recaudar en la entrega (`remainingBalanceOnDeliveryCop`), sin cobrar nunca el envío dos veces.
  - Solo habilita el despacho cuando la confirmación y el pago del envío (si es requerido) están aprobados.
- **C. Historial de Entregas y Revisión**: Consulta automática de entregas previas, rechazos e incidencias reales del cliente en la base de datos (`Historial desconocido` para clientes nuevos) y soporte para revisión manual del puntaje de la transportadora antes de despachar.
- **D. Seguimiento de Entregas Fallidas y Liquidación**: Estados diferenciados de entrega (`AWAITING_CONFIRMATION`, `AWAITING_SHIPPING_PAYMENT`, `READY_FOR_DISPATCH`, `IN_TRANSIT`, `DELIVERY_ATTEMPT_FAILED`, `RESCHEDULING_REQUESTED`, `REFUSED`, `RETURNING_TO_SENDER`, `RETURNED`, `DELIVERED`), estado de pago del cliente y estado de liquidación de la transportadora (`COLLECTION_PENDING`, `SETTLEMENT_PENDING`, `SETTLEMENT_RECEIVED`), registrando costos de ida, retorno y comisión de recaudo, y reintegrando stock solo tras recepción e inspección física.
