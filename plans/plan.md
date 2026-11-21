# Plan de Rediseño e Implementación UX/UI del Panel de Administración VIDECOL

## 1. Diagnóstico de la Aplicación Actual (`1. UNDERSTAND THE EXISTING APPLICATION`)

Tras inspeccionar las rutas administrativas ([`app/admin/page.tsx`](app/admin/page.tsx:15), [`app/admin/orders/[id]/page.tsx`](app/admin/orders/[id]/page.tsx:20), [`app/admin/shipping/page.tsx`](app/admin/shipping/page.tsx:15)), el cliente principal ([`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:141)), la puerta de acceso ([`components/admin/AdminLoginGate.tsx`](components/admin/AdminLoginGate.tsx:16)), las Server Actions ([`app/actions/commerce.ts`](app/actions/commerce.ts:148)), el motor transaccional ([`lib/commerce/engine.ts`](lib/commerce/engine.ts:887)), los permisos ([`lib/commerce/auth.ts`](lib/commerce/auth.ts:227)) y la conexión con la tienda pública ([`lib/shopify/index.ts`](lib/shopify/index.ts:46), [`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:26)), se identificaron los siguientes problemas de experiencia de usuario y arquitectura de interfaz:

1. **Exceso de jerga técnica y financiera:**
   - Etiquetas como *"Productos y Kits BOM"*, *"Inventario y Ledger"*, *"Costo Unitario (WAC)"*, *"Stock En Mano"*, *"Cycle Count"*, *"Devoluciones (RMA)"*, *"RBAC"* e *"Idempotencia"* dificultan la operación diaria para un administrador comercial no técnico.
2. **Navegación fragmentada en 15 pestañas sin filtro de permisos:**
   - El menú lateral en [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:81) expone 15 secciones separadas sin agrupar flujos naturales y sin ocultar las secciones para las cuales el rol activo ([`ROLE_PERMISSIONS`](lib/commerce/auth.ts:227)) no tiene permisos.
3. **Inicio (Dashboard) sobrecargado y poco accionable:**
   - Carece de accesos directos prominentes (**“Crear producto”**, **“Registrar entrada”**, **“Ver pedidos”**) y de una bandeja clara en español sencillo que responda de inmediato qué pedidos requieren atención, qué productos están por agotarse y qué cambió recientemente en el inventario.
4. **Gestión de inventario ambigua y sin vista previa del impacto:**
   - Utiliza un único selector técnico de operaciones (`ADD_AVAILABLE`, `SUBTRACT_AVAILABLE`, `CYCLE_COUNT`, `MARK_DAMAGED`) en lugar de 4 acciones de negocio claras (**Registrar entrada**, **Registrar salida manual**, **Ajustar inventario**, **Registrar devolución**).
   - No muestra una comparación **Cantidad anterior → Cantidad resultante** antes de confirmar el movimiento, ni ofrece una vista de detalle por producto con su historial individual de movimientos, ordenamiento y paginación.
5. **Formulario de producto denso y sin separación por pasos:**
   - Mezcla creación de producto, inventario inicial, apariencia y variantes en un solo bloque sin dividirlo en las 6 secciones lógicas (**Información básica**, **Imágenes**, **Precio**, **Inventario**, **Organización**, **Publicación**), sin advertencia de cambios sin guardar y con estados en inglés (`ACTIVE`, `DRAFT`, `ARCHIVED`) en vez de **Publicado**, **Borrador** y **Archivado**.
6. **Experiencia móvil limitada:**
   - En pantallas pequeñas (`< 768px`) no cuenta con un cajón de navegación (*drawer*) accesible con botón de menú y convierte tablas anchas en contenedores con desplazamiento horizontal en lugar de tarjetas legibles con acciones al alcance del pulgar.

---

## 2. Arquitectura de Navegación y Sistema de Diseño (`2. CREATE A MODERN AND CONSISTENT DESIGN`)

### 2.1. Estructura de 7 Secciones Principales (Filtradas por Rol)

El menú lateral se consolida en **7 secciones claras en español**, visibles únicamente cuando el rol activo tiene el permiso requerido según [`hasPermission()`](lib/commerce/auth.ts:308):

| Sección | ID Interno | Permiso Requerido | Propósito y Sub-vistas Integradas |
| :--- | :--- | :--- | :--- |
| **Inicio** | `dashboard` | `products:read` | Resumen de ventas por período, alertas accionables (*Pedidos por atender*, *Stock bajo*, *Agotados*), atajos rápidos (**Crear producto**, **Registrar entrada**, **Ver pedidos**) y últimos movimientos de inventario. |
| **Productos** | `products` | `products:read` | Catálogo con búsqueda, filtros por línea/categoría/estado (**Publicado**, **Borrador**, **Archivado**) y formulario estructurado en 6 pasos para crear o editar productos y variantes. |
| **Inventario** | `inventory` | `inventory:read` | Tabla y tarjetas móviles con **Existencias**, **Reservadas**, **Disponibles para vender**, **Stock mínimo** y **Estado** (**Disponible**, **Stock bajo**, **Agotado**), glosario integrado, 4 modales de acción con vista previa *Antes → Después*, y panel de historial por producto. |
| **Pedidos** | `orders` | `orders:read` | Gestión unificada de pedidos, filtro rápido **“Requieren atención”**, confirmación Contra Entrega (COD), generación de guías de envío, devoluciones y enlace a trazabilidad 360°. |
| **Clientes** | `customers` | `customers:read` | Directorio de clientes (CRM), historial de compras, moderación de reseñas reales y recuperación de carritos abandonados. |
| **Reportes** | `analytics` | `analytics:read` | Ventas y rentabilidad por período y línea de negocio (*General*, *Filtros de agua*, *Desechables ecológicos*), productos más vendidos, recaudos Contra Entrega y exportación CSV. |
| **Configuración** | `settings` | `settings:read` / `orders:read` | Pasarela Wompi / Mercado Pago, reglas de Contra Entrega, bodegas, proveedores, códigos de descuento, cuentas de equipo (permisos) y registro de actividad. |

```mermaid
flowchart LR
  Admin[Administrador VIDECOL] --> Gate[Puerta de Acceso Segura]
  Gate --> Shell[Panel VIDECOL Responsive]
  Shell --> S1[1. Inicio]
  Shell --> S2[2. Productos]
  Shell --> S3[3. Inventario]
  Shell --> S4[4. Pedidos]
  Shell --> S5[5. Clientes]
  Shell --> S6[6. Reportes]
  Shell --> S7[7. Configuracion]

  S2 -->|Publicar o Editar| Storefront[Tienda Publica y Checkout]
  S3 -->|Disponibles para vender| Storefront
  Storefront -->|Reserva Confirmacion o Cancelacion| S3
  Storefront -->|Nuevos Pedidos| S4
```

### 2.2. Paleta Visual y Componentes
- **Color primario de marca y acción (VIDECOL):** Verde esmeralda `#047857` (hover `#065F46`, fondos suaves `#ECFDF5`, bordes `#A7F3D0`).
- **Superficies y tipografía:** Fondo neutro `#F8FAFC`, tarjetas blancas `#FFFFFF`, bordes sutiles `#E2E8F0`, texto principal `#0F172A`, texto secundario `#475569`.
- **Colores semánticos de estado:**
  - **Disponible / Publicado / Completado:** Verde (`bg-emerald-50 text-emerald-800 border-emerald-200`)
  - **Stock bajo / Borrador / Requiere atención:** Ámbar (`bg-amber-50 text-amber-900 border-amber-200`)
  - **Agotado / Archivado / Error:** Rojo (`bg-red-50 text-red-800 border-red-200`)
- **Accesibilidad:** Contraste AA/AAA, foco de teclado visible (`focus-visible:ring-2 focus-visible:ring-[#047857]`), etiquetas `<label htmlFor>` explícitas y atributos `aria-*` en modales y cajón móvil.

---

## 3. Diseño Detallado por Módulo

### 3.1. Inicio Accionable (`3. MAKE THE DASHBOARD ACTIONABLE`)
- **Barra de bienvenida y atajos prominentes:**
  - Botón primario: **+ Crear producto** (abre directamente el formulario de nuevo producto en **Productos**).
  - Botón secundario destacado: **+ Registrar entrada** (abre el modal de entrada de mercancía en **Inventario**).
  - Botón secundario: **Ver pedidos** (lleva a **Pedidos** filtrando los que requieren atención).
- **Selector de período de ventas:** *Todo el historial*, *Hoy*, *Últimos 7 días*, *Últimos 30 días*, o rango de fechas personalizado.
- **4 Tarjetas de resumen con enlace directo a la vista filtrada:**
  1. **Ventas del período** (con unidades vendidas y enlace a **Reportes**).
  2. **Pedidos que requieren atención** (pedidos pendientes de confirmación COD, pago pendiente o listos para despachar; clic filtra **Pedidos**).
  3. **Productos con stock bajo** (unidades disponibles `> 0` y `<= Stock mínimo`; clic filtra **Inventario** en estado *Stock bajo*).
  4. **Productos agotados** (unidades disponibles `=== 0`; clic filtra **Inventario** en estado *Agotado*).
- **Bloque “Qué necesita tu atención hoy”:** Explicación en español claro de las tareas pendientes (o mensaje de tranquilidad cuando todo está al día, sin inventar actividad ficticia).
- **Tabla de movimientos recientes de inventario:** Últimos movimientos con fecha, producto, tipo de movimiento, cambio en cantidades, motivo, responsable y enlace al historial completo.

### 3.2. Inventario Claro y Confiable (`4. MAKE INVENTORY EASY TO UNDERSTAND`)
- **Mapeo exacto al modelo contable existente ([`lib/commerce/engine.ts`](lib/commerce/engine.ts:887)):**
  - **Existencias** = `onHand` (total físico en bodega: `Disponibles para vender + Reservadas + No disponibles`).
  - **Reservadas** = `committed + reserved` (unidades apartadas para pedidos activos en proceso de pago o pendientes de despacho).
  - **Disponibles para vender** = `available` (unidades que los clientes pueden comprar ahora mismo en la tienda pública).
  - **No disponibles (Dañadas / Revisión / Reserva seguridad)** = `unavailable` (`damaged + qualityControl + safetyStock`).
  - **Stock mínimo** = `reorderPoint` (umbral editable a partir del cual el sistema marca **Stock bajo**).
  - **Estado:**
    - **Agotado** cuando `Disponibles para vender === 0`
    - **Stock bajo** cuando `Disponibles para vender > 0` y `Disponibles para vender <= Stock mínimo`
    - **Disponible** cuando `Disponibles para vender > Stock mínimo`

```mermaid
flowchart TD
  A[Existencias Fisicas en Bodega - onHand] --> B[Disponibles para vender - available]
  A --> C[Reservadas en Pedidos - committed + reserved]
  A --> D[No disponibles - damaged + qualityControl + safetyStock]

  B -->|Checkout Cliente| C
  C -->|Despacho Guia Envios| E[Consumidas del Inventario]
  C -->|Cancelacion o Expiracion TTL| B
  E -->|Devolucion Sellada Nueva| B
  E -->|Devolucion Averiada| D
```

- **Glosario visual desplegable / fijo en la parte superior de Inventario:** Explica en una frase qué significa cada columna y cuándo las unidades se reservan, se descuentan al despachar, se liberan al cancelar o se reintegran en una devolución.
- **Controles de búsqueda, filtros, ordenamiento y paginación:**
  - Búsqueda en tiempo real por **nombre del producto**, **SKU** o **referencia** (`FIL-001`, `ECO-004`, etc.).
  - Filtros por **Línea de negocio**, **Categoría**, **Bodega** y **Estado de inventario** (*Todos*, *Disponible*, *Stock bajo*, *Agotado*).
  - Ordenamiento por: *Menor disponibilidad primero*, *Mayor disponibilidad*, *Nombre (A-Z)*, *SKU*.
  - Paginación limpia con selector de tamaño de página y estado vacío con botón **“Limpiar filtros”**.
- **4 Acciones Específicas (en lugar de un botón genérico “Editar stock”):**
  1. **Registrar entrada:** Suma unidades nuevas recibidas de proveedor o producción (`ADD_AVAILABLE`).
  2. **Registrar salida manual:** Descuenta unidades por muestras, consumo interno o baja manual (`SUBTRACT_AVAILABLE`).
  3. **Ajustar inventario:** Corrige el conteo físico exacto o mueve unidades a averiadas/revisión (`SET_AVAILABLE` / `CYCLE_COUNT` / `MARK_DAMAGED`).
  4. **Registrar devolución:** Registra el retorno físico de un producto indicando si vuelve a **Disponibles para vender** (sellado intacto) o a **No disponibles / Averiado** (empaque abierto o dañado).
- **Modal de confirmación con vista previa Antes → Después:**
  - Muestra claramente:
    - **Disponibles actuales:** `X uds` → **Disponibles después del cambio:** `Y uds`
    - **Existencias actuales:** `A uds` → **Existencias después del cambio:** `B uds`
  - Valida cantidades (`> 0`, prohibiendo dejar stock negativo), exige motivo y referencia opcional (orden de compra, pedido o factura), y bloquea envíos duplicados mientras `isPending` está activo.
- **Vista de detalle de inventario por producto (Drawer / Modal):**
  - Muestra desglose por bodega, edición rápida de **Stock mínimo**, y el historial cronológico exclusivo de ese SKU (quién hizo el movimiento, fecha y hora, tipo, cambio `Anterior → Nuevo`, motivo y documento/pedido relacionado).

### 3.3. Creación y Edición de Productos en 6 Pasos (`5. SIMPLIFY PRODUCT CREATION AND EDITING`)
El formulario de producto (tanto para crear como para editar un producto existente) se organiza en 6 bloques claros con ejemplos y validación en línea:
1. **1. Información básica:** Nombre del producto, descripción comercial, especificaciones técnicas y guía de instalación/uso.
2. **2. Imágenes:** Subida de archivo local o URL, vista previa cuadrada `1:1` sin recortes (`object-fit: contain`), reordenamiento de imágenes y personalización de fondo/escala de la tarjeta.
3. **3. Precio:** Precio de venta en COP, precio anterior (tachado opcional), costo unitario de compra y cálculo automático de ganancia y margen en vivo.
4. **4. Inventario:**
   - Al **crear** un producto: permite definir el **Inventario inicial de apertura**, la unidad de medida (`unidad`, `paquete x 50 uds`, `rollo x 100 bolsas`), la bodega inicial y el **Stock mínimo** de alerta.
   - Al **editar** un producto existente: muestra las **Disponibles para vender** actuales y un botón directo a **“Registrar entrada o ajuste en Inventario”**, distinguiendo claramente la ficha del producto de los movimientos futuros de stock.
   - Soporte de presentaciones individuales y packs mayoristas con conversión automática de unidades.
5. **5. Organización:** Línea de negocio (*Filtros de agua*, *Desechables ecológicos* o cualquier línea futura), categoría libre con sugerencias rápidas (*Sistemas de Grifo*, *Cartuchos y Recambios*, *Vasos y Bebidas*, *Platos y Contenedores*, *Cubiertos y Pitillos*, *Bolsas y Empaques*), SKU, referencia y certificación ecológica opcional.
6. **6. Publicación:** Selector claro entre **Publicado** (`ACTIVE` — visible en la tienda), **Borrador** (`DRAFT` — oculto al público mientras se prepara) y **Archivado** (`ARCHIVED` — retirado del catálogo activo sin borrar historial de pedidos).
- **Protección contra pérdida de cambios:** Indicador visual *"Tienes cambios sin guardar"* y confirmación antes de cerrar o cambiar de producto si el formulario fue modificado.

### 3.4. Conexión en Tiempo Real con la Tienda y Móvil (`6. CONNECT THE ADMIN TO THE STOREFRONT` & `7. MAKE EVERY WORKFLOW WORK ON MOBILE`)
- **Sincronización con Storefront:**
  - Los productos en estado **Publicado** aparecen inmediatamente en `/` y `/products` en su línea y categoría correspondiente.
  - Los productos en **Borrador** o **Archivado** no se exponen en el catálogo público pero conservan intactos los pedidos históricos.
  - El checkout valida siempre contra `Disponibles para vender` y los eventos de pago verificados son idempotentes.
  - Los reembolsos financieros no reintegran mercancía física automáticamente a menos que el administrador apruebe la inspección física como unidad sellada.
- **Diseño Responsivo Mobile-First (`320px` a `1440px+`):**
  - Barra superior móvil con botón **☰ Menú**, título de la sección activa y acceso rápido a **+ Crear** / **Actualizar**.
  - Cajón lateral (*Navigation Drawer*) deslizable en móvil con cierre por toque externo o tecla `Escape`.
  - En pantallas `< 768px`, las tablas de **Inventario**, **Productos** y **Pedidos** se presentan también con tarjetas móviles optimizadas donde nombre, imagen, estado, cantidades y botones de acción son legibles sin desplazamiento horizontal.

---

## 4. Lista de Tareas de Implementación

1. **Actualizar soporte de backend y permisos en [`app/actions/commerce.ts`](app/actions/commerce.ts:854) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts:4437):**
   - Asegurar que [`adminUpdateProductAction()`](app/actions/commerce.ts:1188) permita editar todos los campos de las 6 secciones (incluyendo `technicalSpecs`, `installationGuide`, `capacityInfo`, `sku`, `presentationTitle`, `status: "ACTIVE" | "DRAFT" | "ARCHIVED"`) y que [`adminAdjustInventoryAction()`](app/actions/commerce.ts:822) soporte referencia documental opcional para entradas, salidas manuales, ajustes y devoluciones.
2. **Implementar el nuevo diseño y arquitectura de 7 secciones en [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:141):**
   - Sidebar filtrada por permisos RBAC + cajón de navegación móvil (*drawer*).
   - **Inicio** con métricas por período, alertas en español claro, atajos (**Crear producto**, **Registrar entrada**, **Ver pedidos**) y movimientos recientes.
   - **Inventario** con columnas claras (**Existencias**, **Reservadas**, **Disponibles para vender**, **Stock mínimo**, **Estado**), explicaciones de cada término, filtros, ordenamiento, paginación, vista de detalle con historial por producto y los 4 modales de acción con vista previa **Cantidad anterior → Cantidad resultante**.
   - **Productos** con estados **Publicado**, **Borrador**, **Archivado**, formulario organizado en las 6 secciones con validación en línea, ejemplos útiles y protección contra cambios sin guardar.
   - **Pedidos**, **Clientes**, **Reportes** y **Configuración** organizados con lenguaje comercial claro y diseño adaptable a móvil.
3. **Verificación End-to-End, Capturas y Guía en Español (`8. VERIFY AND DELIVER`):**
   - Ejecutar pruebas automatizadas de extremo a extremo validando creación y publicación de producto, edición y reflejo en tienda pública, registro de entrada de stock, ajuste con historial, procesamiento de pedido, idempotencia de pagos y permisos RBAC.
   - Capturar vistas de escritorio y móvil y entregar la guía operativa en español para el administrador.
