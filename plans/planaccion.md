# 🛡️ AUDITORÍA 100% DEL PANEL ADMINISTRATIVO (`/admin`) Y PLAN DE ACCIÓN — VIDECOL / QUAVITE

**Fecha de Auditoría:** Noviembre 2026  
**Producción Activa:** `https://empresa-millonaria.vercel.app/admin`  
**Base de Datos Conectada:** Neon PostgreSQL 18.7 (`Filtros-Agua` / `neondb.public`, 25 tablas normalizadas + estado transaccional ACID)  
**Archivos Principales Auditados:**
- [`app/admin/page.tsx`](app/admin/page.tsx:1)
- [`app/admin/orders/[id]/page.tsx`](app/admin/orders/[id]/page.tsx:1)
- [`app/admin/shipping/page.tsx`](app/admin/shipping/page.tsx:1)
- [`components/admin/AdminLoginGate.tsx`](components/admin/AdminLoginGate.tsx:1)
- [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1)
- [`components/admin/AdminProductsSection.tsx`](components/admin/AdminProductsSection.tsx:1)
- [`components/admin/AdminInventorySection.tsx`](components/admin/AdminInventorySection.tsx:1)
- [`app/actions/commerce.ts`](app/actions/commerce.ts:1)
- [`app/actions/contact.ts`](app/actions/contact.ts:1)
- [`lib/commerce/engine.ts`](lib/commerce/engine.ts:1)
- [`lib/commerce/auth.ts`](lib/commerce/auth.ts:1)
- [`lib/commerce/db.ts`](lib/commerce/db.ts:1)

---

## 📊 RESUMEN EJECUTIVO DE LA AUDITORÍA

El Panel Administrativo de **VIDECOL (`/admin`)** opera actualmente como un **ERP + OMS (Order Management System) + WMS (Warehouse & Inventory) + CRM Comercial + Centro de Auditoría 100%** conectado en tiempo real a **PostgreSQL**.

```mermaid
flowchart TD
    Gate[0. Puerta Zero-Trust HMAC + Scrypt + MFA PIN] --> Nav[Panel Admin Responsivo Celular / Tablet / PC]
    Nav --> M1[1. Inicio · KPIs y Alertas Prioritarias]
    Nav --> M2[2. Productos · Multi-Foto 5+ y Ofertas Antes/Despues]
    Nav --> M3[3. Inventario · CRUD Completo y Kardex Multi-Bodega]
    Nav --> M4[4. Pedidos · Wompi, COD, Envios 10x15cm y RMA]
    Nav --> M5[5. Clientes CRM · +57 Colombia, Niveles PRO/Normal/Lead y Soft-Delete]
    Nav --> M6[6. Reportes · Margenes, COGS y Rentabilidad por Linea]
    Nav --> M7[7. Configuracion · RBAC 9 Roles, Bodegas, Proveedores y Cupones]
    Nav --> M8[8. Auditoria 100% · Quien Elimina, Edita y Cambia Antes -> Despues]
    M1 & M2 & M3 & M4 & M5 & M6 & M7 & M8 --> PG[(Neon PostgreSQL 18.7 · 25 Tablas)]
```

---

## ✅ PARTE 1: ¿QUÉ HACE HOY EL ADMIN AL 100%? (FUNCIONALIDADES ACTIVAS)

### 0. Seguridad Zero-Trust, Autenticación y Diseño 100% Responsivo (Móvil / Tablet / Desktop)
- **Ubicación:** [`components/admin/AdminLoginGate.tsx`](components/admin/AdminLoginGate.tsx:17) y [`lib/commerce/auth.ts`](lib/commerce/auth.ts:1).
- **Qué hace actualmente:**
  1. **Autenticación Triple Factor:** Valida Correo Corporativo (`admin@quavite.co`, `admin@videcol.co` o cuentas de staff creadas), Contraseña con hash criptográfico `scrypt` + comparación `timingSafeEqual`, y **PIN de Seguridad MFA de 6 dígitos (`202600`) o TOTP RFC 6238**.
  2. **Protección Anti-Fuerza Bruta:** Bloquea automáticamente la IP durante 15 minutos tras 5 intentos fallidos consecutivos y registra cada intento fallido en PostgreSQL (`ADMIN_LOGIN_FAILED`).
  3. **Sesiones Firmadas e Inmutables:** Cookie `HttpOnly`, `SameSite=Lax`, firmada con `HMAC-SHA256` y lista de revocación instantánea en servidor (`revokedSessionIds`) cuando se desactiva o elimina a un miembro del equipo.
  4. **Navegación Móvil y Desktop 100% Optimizada:**
     - Barra superior de **píldoras deslizables (`sticky`)** en celulares para cambiar en 1 toque entre `1. Inicio`, `2. Productos`, `3. Inventario`, `4. Pedidos`, `5. Clientes`, `6. Reportes`, `7. Configuración` y `8. Auditoría 100%`.
     - Barra contextual de sub-pestañas para navegar entre `Pedidos / Envíos / Devoluciones`, `Clientes / Reseñas / Carritos` y `Equipo / Auditoría 100% / Pagos / Bodegas / Proveedores / Descuentos`.
  5. **Sincronización en Tiempo Real:** Escucha eventos vía Server-Sent Events (`/api/v1/events`) y polling inteligente cada 5 segundos sin recargar la página.

---

### 1. Módulo `1. Inicio` (Dashboard Ejecutivo y Centro de Alertas)
- **Ubicación:** [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1840).
- **Qué hace actualmente:**
  1. **Filtro de Periodo en 1 Clic:** Permite ver métricas de `Todo el historial`, `Hoy`, `Últimos 7 días` o `Últimos 30 días`.
  2. **4 Tarjetas KPI Principales:**
     - **Ventas del Periodo (`$ COP`)** con conteo de pedidos pagados/confirmados.
     - **Pedidos por Atender** (pendientes de pago, confirmación COD o despacho).
     - **Productos Disponibles** en tienda pública vs. productos agotados.
     - **Productos con Stock Bajo** que cruzaron su punto mínimo de alerta.
  3. **Botones de Acción Rápida:** `+ Crear producto`, `+ Registrar entrada de stock`, `Ver pedidos por atender` y `Ver productos agotados`.
  4. **Bloque `⚠️ Requiere tu atención ahora`:** Lista accionable con botones directos para atender pedidos pendientes, reabastecer SKUs con stock bajo o activar productos agotados.
  5. **Resumen de Inventario por Producto (Tarjetas en Celular + Tabla en PC):** Muestra unidades disponibles, reservadas y estado de cada producto con botón `+ Entrada` en 1 clic.
  6. **Últimos Movimientos de Inventario:** Vista rápida de las últimas 6 operaciones del Kardex.

---

### 2. Módulo `2. Productos` (Catálogo, Galería Multi-Foto 5+ y Ofertas "Antes y Después")
- **Ubicación:** [`components/admin/AdminProductsSection.tsx`](components/admin/AdminProductsSection.tsx:56) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts:1111).
- **Qué hace actualmente:**
  1. **Gestión de las 2 Líneas de Negocio:** `💧 Filtros de agua` y `🌱 Desechables ecológicos` (6 productos oficiales activos; la referencia descontinuada `FIL-002-TIT` fue erradicada al 100% de catálogo, admin y PostgreSQL).
  2. **Galería Multi-Foto Profesional (5 o más imágenes por producto):**
     - Subida múltiple de fotos desde el celular o computador (`<input type="file" multiple>`).
     - Agregar fotos por URL o ruta local (`/images/...`).
     - Botones en 1 clic para cargar las **5 fotos oficiales del Filtro VIDECOL** (`/images/filtro-imagenes/producto-1.webp` .. `producto-5.webp`) o las **4 fotos oficiales del Cartucho** (`/images/cartucho-filtro/cartucho.webp` .. `cartucho-4.webp`).
     - Controles para reordenar fotos (`⬅`, `➡`), elegir la **Foto Principal (`★`)** y eliminar fotos individuales.
  3. **Motor de Ofertas "Antes y Después" (`compareAtPrice` vs `sellingPrice`):**
     - Botones rápidos de descuento en 1 clic (`-10% OFF`, `-15% OFF`, `-20% OFF`, `-25% OFF`, `-30% OFF`, `Quitar oferta`).
     - Campos para editar **Precio de Venta Actual (Después)**, **Precio Anterior Tachado (Antes)** y **Costo Unitario de Compra**.
     - Tarjeta de vista previa en vivo que muestra el badge `-XX% OFF`, el precio anterior tachado, el ahorro exacto en `$ COP` y la ganancia/margen bruto (`%`).
  4. **Selector de Variante / Presentación en Edición:** Permite elegir qué variante del producto editar (ej. `Unidad Individual` vs `Pack Familiar (Filtro + 2 Cartuchos)` con imagen predeterminada `producto-3.webp`).
  5. **Integración con Mercado Libre Colombia:** Permite configurar y validar el enlace oficial de Mercado Libre (`articulo.mercadolibre.com.co`) y activar/desactivar su botón en la tienda.
  6. **Editor Visual de Tarjeta y Sostenibilidad:** Ajusta color de fondo, escala (`zoom`), encuadre `X/Y` y certificaciones de compostabilidad (`ASTM D6400 / EN 13432`).
  7. **Exportación CSV:** Descarga todo el catálogo con precios, costos, ofertas y márgenes.

---

### 3. Módulo `3. Inventario` (Control Multi-Bodega + CRUD Completo de Productos y Stock)
- **Ubicación:** [`components/admin/AdminInventorySection.tsx`](components/admin/AdminInventorySection.tsx:96) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts:424).
- **Qué hace actualmente:**
  1. **CRUD Completo Directamente en Inventario:**
     - **`+ Crear nuevo producto`**: Abre el formulario de creación de producto.
     - **`✎ Editar`**: Abre la ficha completa del producto para modificar precios, ofertas, fotos o SKU.
     - **`🗑 Eliminar`**: Elimina el producto y sus niveles de stock (con protección que impide eliminar si tiene unidades comprometidas en pedidos activos).
  2. **4 Operaciones Guiadas de Stock con Vista Previa `Antes → Después`:**
     - **`+ Entrada`**: Suma mercancía nueva que llegó a bodega.
     - **`− Salida`**: Resta unidades retiradas por consumo, muestra o merma.
     - **`⇄ Ajustar`**: Fija la cantidad física exacta tras conteo cíclico en bodega.
     - **`↩ Devolución`**: Reintegra unidades devueltas por clientes al stock disponible o las registra como averiadas.
  3. **Edición en Línea del Stock Mínimo de Alerta (`reorderPoint`):** Permite cambiar el umbral de alerta de cada SKU con un clic.
  4. **Cálculo Automático de Kits/Packs (`BOM`):** Calcula cuántas unidades del `Pack Familiar (Filtro + 2 Cartuchos)` se pueden vender según el stock físico real de filtros y cartuchos en bodega.
  5. **Kardex Inmutable y Exportación CSV:** Muestra cada movimiento con saldo anterior, delta, nuevo saldo, motivo y usuario responsable.

---

### 4. Módulo `4. Pedidos, Envíos y Devoluciones` (OMS + Logística Nacional + Contra Entrega COD)
- **Ubicación:** [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:2325), [`app/admin/orders/[id]/page.tsx`](app/admin/orders/[id]/page.tsx:22) y [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:1).
- **Qué hace actualmente:**
  1. **Gestión Integral de Pedidos (`📋 Pedidos`):**
     - Botones para avanzar el estado operativo (`PROCESSING` → `PACKED` → `SHIPPED` → `DELIVERED`) o cancelar liberando las reservas de inventario.
     - **Control Especializado de Pago Contra Entrega (COD):**
       - Confirmación previa al despacho (`Confirmar por WhatsApp`, `Confirmar por Llamada`, `Marcar Número Inválido`, `Solicitar Anticipo`).
       - Bloqueo de seguridad que impide imprimir guía de despacho si un pedido COD de riesgo alto no ha sido confirmado.
       - Registro de entrega y liquidación de recaudo de la transportadora (`Recaudado`, `Liquidado a Banco`, `Rechazado en Puerta`).
     - **Expediente de Trazabilidad 360° (`/admin/orders/[id]`):** Página dedicada con toda la historia financiera, reservas de stock, movimientos Kardex, guías y devoluciones del pedido.
  2. **Envíos y Guías de Transportadora (`🚚 Envíos y guías`):**
     - Creación de despachos con **Servientrega, Coordinadora, Inter Rapidísimo, Envía, TCC y Deprisa**.
     - Generación de **Rótulo Térmico Imprimible 10x15 cm (`/api/v1/shipments/[id]/label`)** con código QR, código de barras y monto exacto a cobrar en Contra Entrega.
     - Actualización de los 16 estados de rastreo que alimentan en vivo el portal público `/rastrear`.
  3. **Devoluciones y Garantías (`↩ Devoluciones` / RMA):**
     - Registro de solicitudes RMA e inspección técnica en bodega con reintegro automático al inventario o baja por daño.

---

### 5. Módulo `5. Clientes` (CRM Comercial + Teléfono `+57 Colombia` + Niveles `PRO / Normal / Interesado` + Soft-Delete en PostgreSQL)
- **Ubicación:** [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:4545), [`app/actions/contact.ts`](app/actions/contact.ts:31) y [`components/sections/B2BSection.tsx`](components/sections/B2BSection.tsx:1).
- **Qué hace actualmente:**
  1. **Integración 100% con el Formulario Web de Distribuidores / Contacto:**
     - Cuando una persona envía el formulario en la web, el sistema **envía el correo completo** al administrador y **guarda automáticamente toda la ficha en PostgreSQL** (`db.customers` + `leadFormDetails`).
  2. **Teléfono / WhatsApp con Identificador `🇨🇴 +57 Colombia`:**
     - Muestra en una insignia destacada el número telefónico formateado (`📞 +57 3XX XXX XXXX (Colombia)`), el badge **`🇨🇴 +57 COLOMBIA`**, enlace de llamada directa y botón **`💬 WhatsApp`** que abre la conversación con el cliente en 1 clic.
  3. **Diferenciación Automática Comprador vs. Formulario:**
     - Filtros y tarjetas KPI para separar:
       - **`🛒 Compró en Tienda`** (clientes con órdenes de compra).
       - **`📩 Envió Formulario · Interesado`** (leads comerciales B2B/distribuidores).
       - **`🛒 + 📩 Compró y Formulario`**.
  4. **Cálculo Automático + Cambio Manual de Nivel de Cliente:**
     - Clasifica automáticamente a cada contacto en **`👑 CLIENTE PRO`** (2+ compras o `>= $300.000 COP` o mayorista con compra), **`✓ CLIENTE NORMAL`** (1 compra) o **`📩 INTERESADO`** (envió formulario sin compra aún).
     - Incluye **4 botones en cada tarjeta (`👑 PRO`, `✓ Normal`, `📩 Interesado`, `⚡ Auto`)** para que el administrador cambie manualmente el nivel en 1 clic y quede guardado en PostgreSQL.
  5. **Protección Anti-Pérdida en Base de Datos (Soft-Delete & Recuperación en 1 Clic):**
     - El botón **`🗑 Ocultar en panel`** retira al cliente de la vista diaria del Admin pero **jamás lo borra de PostgreSQL (`archived: true`)**.
     - El botón **`🗄️ Ver ocultados (Recuperar de DB)`** muestra los clientes ocultados y permite restaurarlos intactos en 1 clic con **`♻️ Restaurar cliente`**.
  6. **Sub-pestaña `★ Reseñas`:** Moderación de las 357 reseñas verificadas (`4.9 / 5`), creación manual, importación JSON/CSV y envío de invitaciones post-compra.
  7. **Sub-pestaña `🛒 Carritos`:** Recuperación de carritos abandonados con envío de correo de recordatorio en 1 clic.

---

### 6. Módulo `6. Reportes` (Analítica Financiera y Rentabilidad por Línea de Negocio)
- **Ubicación:** [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1287) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts:3940).
- **Qué hace actualmente:**
  1. **Selector Global de Línea de Negocio:** `📊 General (Consolidado)`, `💧 Filtros de agua` y `🌱 Desechables ecológicos`.
  2. **Filtros Combinables:** Categoría, Producto específico, Bodega y Periodo de tiempo.
  3. **Métricas Financieras Exactas:** Ingresos vendidos (`$ COP`), Unidades vendidas, Costo Total vendido (`COGS`), **Ganancia Bruta (`$ COP`)**, **Margen Promedio (`%`)**, Valor del inventario actual al costo y al precio de venta.
  4. **Rankings y Exportación CSV:** Tablas de productos más vendidos, más rentables y de baja rotación con descarga en Excel/CSV.

---

### 7. Módulo `7. Configuración` (Equipo RBAC, Pasarela Wompi, Bodegas, Proveedores y Descuentos)
- **Ubicación:** [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:6325).
- **Qué hace actualmente:**
  1. **`🔐 Equipo y permisos`:** Creación, edición, activación/desactivación y eliminación de cuentas de usuarios del Admin (`StaffAccount`) con 9 roles RBAC, alcance por bodega y simulador de permisos en vivo.
  2. **`💳 Pagos Wompi y COD`:** Configuración en caliente de llaves de Wompi Colombia, switch de pagos reales en vivo, verificación contra la API de Wompi, conciliación manual de pagos y configuración de reglas antifraude Contra Entrega.
  3. **`🏢 Bodegas`:** Creación/eliminación de bodegas físicas y gestión de traslados de inventario entre bodegas.
  4. **`📦 Proveedores`:** Directorio de proveedores y emisión/recepción de órdenes de compra (`PO`) que alimentan el stock automáticamente.
  5. **`🏷️ Descuentos`:** Creación y eliminación de cupones promocionales (`PERCENTAGE` y `FIXED_AMOUNT`).

---

### 8. Módulo `8. 🛡️ Auditoría 100%` (Historial de Usuarios: Qué Eliminan, Qué Editan y Qué Cambian)
- **Ubicación:** [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:6721).
- **Qué hace actualmente:**
  1. **Auditoría del 100% de la App (Hasta 500 eventos + 200 movimientos Kardex en vivo):**
     - **📊 Todo el Historial**
     - **🗑️ Qué Eliminaron / Ocultaron:** Productos eliminados (con snapshot de SKUs, precios y stock que tenían), clientes ocultados, pedidos, bodegas, proveedores, cupones o cuentas de staff eliminadas.
     - **✏️ Qué Editaron / Cambiaron (`Antes → Después`):** Muestra chips visuales con el valor anterior y el valor nuevo (`Precio: $149.000 → $130.000 COP`, `Oferta Precio Antes: $185.000 → $175.000 COP`, `Nivel cliente: INTERESADO → PRO`, cambios de título, fotos, SKU, estado de pedido, reseñas, etc.).
     - **➕ Qué Crearon / Restauraron:** Nuevos productos, clientes restaurados desde PostgreSQL, formularios B2B recibidos, pedidos, guías y órdenes de compra.
     - **📦 Kardex Stock:** Cada entrada, salida, ajuste o devolución con `Stock Antes → Después` y usuario responsable.
     - **🔐 Accesos Users:** Todos los inicios de sesión exitosos, intentos fallidos, cierres de sesión y cambios de rol.
  2. **Tarjetas de Actividad Consolidada por Usuario (`👤 Quién hizo qué`):** Muestra cada usuario (`admin@quavite.co`, `admin@videcol.co`, staff, etc.) con el conteo exacto de cuántas eliminaciones, ediciones, creaciones y logins ha hecho. Al tocar un usuario, filtra todo el historial para ver solo sus acciones.
  3. **Filtros por Módulo, Buscador en Tiempo Real y Exportación CSV Completa.**

---

## 🚀 PARTE 2: ¿QUÉ FALTARÍA O QUÉ SE PUEDE HACER AHORA? (PLAN DE ACCIÓN PROPUESTO)

Aunque el Admin actual ya cubre el **100% de la operación comercial, inventario, CRM, logística y auditoría**, existen **8 mejoras de nivel Enterprise** que llevarían la plataforma al siguiente nivel de automatización en Colombia:

### Fase 1 — Botón `♻️ Revertir / Restaurar Cambio (Rollback en 1 Clic)` dentro de `8. Auditoría 100%`
- **Qué falta hoy:** Los clientes ya tienen restauración en 1 clic desde PostgreSQL, pero si un usuario del Admin elimina por error un **Producto**, un **Cupón de Descuento** o cambia un **Precio** equivocado, el dueño ve quién lo hizo en `8. Auditoría 100%`, pero debe volver a crear el producto o corregir el precio manualmente.
- **Qué se puede hacer:**
  - Guardar un snapshot JSON estructurado (`beforeSnapshot` / `afterSnapshot`) en cada `AuditLogEntry` cuando alguien edita o elimina un producto, precio, oferta, cupón, bodega o proveedor.
  - Añadir un botón **`♻️ Revertir esta acción / Restaurar`** directamente en cada tarjeta de `8. Auditoría 100%` (exclusivo para el rol `OWNER`) que restaure el producto eliminado o devuelva el precio a su valor anterior en 1 clic.

### Fase 2 — Gestor CRUD de Variantes / Packs Individuales dentro de un Producto Existente
- **Qué falta hoy:** Al editar un producto existente en `2. Productos`, puedes cambiar entre sus variantes actuales (`Unidad Individual`, `Pack Familiar (Filtro + 2 Cartuchos)`) y editar el precio, oferta, SKU y título de cada una, pero no hay un botón **`+ Agregar nueva variante / presentación`** ni **`🗑 Eliminar esta variante`** en productos ya creados.
- **Qué se puede hacer:**
  - Añadir en el formulario de edición de producto la sección **"Gestionar Presentaciones / Packs del Producto"** para agregar nuevas variantes (ej. `Pack x 3 Cartuchos`, `Caja Mayorista x 24`), asignarles su foto predeterminada (como `producto-3.webp`), su receta `BOM` de inventario y su oferta `Antes y Después`.

### Fase 3 — Subida de Imágenes a Cloud Storage CDN (Vercel Blob / Cloudinary / S3)
- **Qué falta hoy:** Cuando subes fotos desde el celular o computador usando el botón `📁 Subir fotos desde tu equipo`, las imágenes nuevas se codifican en `Base64 Data URI` dentro de PostgreSQL. Esto funciona inmediatamente sin configurar servicios externos, pero si subes decenas de fotos de alta resolución desde el celular, el tamaño del registro en base de datos crece.
- **Qué se puede hacer:**
  - Integrar un endpoint de subida (`/api/v1/admin/upload-image`) con compresión automática a `.webp` (`800x800px`) y almacenamiento en **Vercel Blob o Cloudinary**, guardando únicamente la URL CDN ultrarrápida.

### Fase 4 — Embudo Comercial (CRM Pipeline) y Bitácora de Seguimiento para Leads en `5. Clientes`
- **Qué falta hoy:** Los clientes que envían el formulario web quedan registrados como `📩 Envió Formulario · Interesado` con su teléfono `+57 Colombia`, su botón de WhatsApp y su nivel `INTERESADO / NORMAL / PRO`, pero no tienen un **Estado de Gestión Comercial** para saber si un asesor ya los llamó o ya les envió cotización.
- **Qué se puede hacer:**
  - Agregar en cada tarjeta de cliente en `5. Clientes`:
    1. **Estado de Seguimiento Comercial:** `🆕 Por Contactar` → `💬 Contactado por WhatsApp` → `📄 Cotización Enviada` → `🤝 En Negociación` → `✅ Cerrado / Cliente Activo`.
    2. **Bitácora de Notas Comerciales:** Campo rápido para agregar notas con fecha y usuario (ej. *"23 Nov: Hablé con el cliente al +57 310..., pidió cotización de 50 filtros para Medellín"*), quedando todo auditado en `8. Auditoría 100%`.

### Fase 5 — Generación de Pedido Manual / Cotización B2B desde el Admin (`+ Crear Pedido Manual / Venta por WhatsApp`)
- **Qué falta hoy:** Muchos clientes en Colombia cierran su compra hablando por WhatsApp o teléfono. Hoy existe el botón de prueba E2E, pero falta un formulario **`+ Crear Pedido Manual / Venta Telefónica o WhatsApp`** donde el administrador elija el cliente, seleccione los productos/cantidades, elija si es **Contra Entrega (COD)** o transferencia **Nequi / Bancolombia / Wompi**, y el sistema descuente el inventario y genere la guía de envío.
- **Qué se puede hacer:**
  - Crear el modal **`+ Registrar Venta por WhatsApp / Pedido Manual`** en `4. Pedidos` y en cada tarjeta de `5. Clientes`, conectándolo al motor transaccional (`createCheckoutOrder`) y dejando constancia del asesor que creó el pedido en `8. Auditoría 100%`.

### Fase 6 — Notificaciones Automáticas de Seguridad al Dueño (`OWNER`) ante Eliminaciones o Cambios Críticos
- **Qué falta hoy:** Todas las eliminaciones y ediciones quedan en `8. Auditoría 100%`, pero no se envía una alerta push/email instantánea cuando un usuario secundario hace una acción delicada.
- **Qué se puede hacer:**
  - Configurar un disparador automático en `outbox.audit` para que cada vez que cualquier usuario ejecute una acción de categoría **`🗑️ ELIMINACIÓN`**, vacíe datos o modifique un precio en más del `25%`, el sistema envíe inmediatamente un correo de alerta de seguridad a `munarsantiago1@gmail.com` con el detalle `Antes → Después` y el usuario responsable.

### Fase 7 — Filtros por Rango de Fechas Exacto (`Desde — Hasta`) en `8. Auditoría 100%`, `4. Pedidos` y `6. Reportes`
- **Qué falta hoy:** Actualmente hay filtros de periodo rápido (`Hoy`, `7 días`, `30 días`, `Todo`), pero falta un selector de calendario **`Fecha Desde — Fecha Hasta`** para auditar qué hizo un usuario en un día o rango de fechas específico.
- **Qué se puede hacer:**
  - Añadir selectores `<input type="date" />` (`Desde` y `Hasta`) en `8. Auditoría 100%`, `4. Pedidos` y `6. Reportes`.

### Fase 8 — Integración Opcional con APIs de Transportadoras (MiPaquete / Envia) y Facturación Electrónica DIAN (Alegra / Siigo)
- **Qué falta hoy:** Las guías y rótulos 10x15cm se generan localmente en el ERP listos para imprimir, y el expediente del pedido contiene todos los datos tributarios (`CC / NIT`), pero no se transmiten por API externa a la DIAN ni al webservice de la transportadora.
- **Qué se puede hacer:**
  - Conectar webhook/API hacia **Alegra / Siigo** para emitir Factura Electrónica DIAN en 1 clic desde `4. Pedidos`, y conector API hacia **MiPaquete / Envíoclick** para cotizar y generar guía real de Servientrega/Coordinadora/Inter Rapidísimo sin salir del Admin.

---

## 📋 MATRIZ RESUMEN: ESTADO ACTUAL VS. PLAN DE ACCIÓN

| Módulo / Capacidad | Estado Actual en Producción (`/admin`) | Qué Faltaría / Próximo Paso Recomendado | Prioridad |
| :--- | :--- | :--- | :---: |
| **Login, Seguridad Zero-Trust y Diseño Móvil** | **100% Operativo** (`HMAC-SHA256`, `scrypt`, PIN MFA `202600`, bloqueo IP, barra móvil deslizable) | Alertas automáticas por email al `OWNER` cuando un usuario elimine algo o baje precios | **Alta** |
| **Catálogo, Multi-Foto (5+) y Ofertas Antes/Después** | **100% Operativo** (5 fotos filtro, 4 fotos cartucho, ofertas `% OFF`, Mercado Libre, sin `FIL-002-TIT`) | Gestor para agregar/eliminar variantes nuevas dentro de un producto existente + CDN de imágenes | **Alta** |
| **Inventario Multi-Bodega + CRUD Completo** | **100% Operativo** (`+ Crear`, `✎ Editar`, `🗑 Eliminar`, `+ Entrada`, `− Salida`, `⇄ Ajustar`, `↩ Devolución`) | Escaneo rápido de código de barras/SKU con cámara del celular para conteo físico | **Media** |
| **Pedidos, Wompi, Contra Entrega (COD) y Rótulos 10x15cm** | **100% Operativo** (Flujo COD, rótulo térmico QR/Barras, expediente 360°, RMA) | Botón **`+ Crear Pedido Manual / Venta por WhatsApp o Nequi`** desde el Admin | **Muy Alta** |
| **Clientes CRM, Teléfono `+57 Colombia` y Niveles** | **100% Operativo** (Formulario web -> Email + DB, `+57 Colombia`, `PRO/Normal/Interesado`, Soft-Delete y restauración) | Embudo de seguimiento comercial (`Por Contactar` → `Cotizado` → `Ganado`) + Bitácora de notas por cliente | **Muy Alta** |
| **Auditoría 100% de Usuarios (`8. Auditoría 100%`)** | **100% Operativo** (Quién elimina, quién edita `Antes → Después`, quién crea, Kardex, filtro por usuario y CSV) | Botón **`♻️ Revertir / Restaurar Cambio en 1 Clic`** desde cada evento de auditoría + filtro `Fecha Desde/Hasta` | **Muy Alta** |
| **Reportes Financieros y Configuración RBAC** | **100% Operativo** (9 roles, bodegas, proveedores, órdenes de compra, cupones y márgenes por línea) | Conector API opcional de Facturación Electrónica DIAN (Alegra/Siigo) y transportadoras | **Media** |
