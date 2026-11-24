# Auditoría de marketing de VIDECOL

**24 de noviembre de 2026 · Tienda colombiana · Precios en COP**  
**Repositorio auditado:** `https://github.com/SantiagoMunarOrtiz/EmpresaMillonaria.git`  
**Commit base revisado:** `6b2526349d63222e6881cf6903c6b8fe4c75d276` (`6b25263`)  
**Rama de desarrollo y auditoría activa:** `sec/videcol-checkout-e2e-audit-20261124`  
**Dominio de producción:** `https://www.videcol.com`

---

## Resumen Ejecutivo · Primera campaña recomendada

**Primera campaña recomendada.** Conservar los precios públicos de **$300.000 COP** por el filtro ([`FIL-001-IND`](lib/commerce/seed.ts:679)) y **$40.000 COP** por el cartucho ([`CAR-001-UNI`](lib/commerce/seed.ts:827)). Probar el bono **`VIDECOL5`** (5 % de descuento) sobre esos precios efectivos. El cliente pagaría **$285.000 COP** y **$38.000 COP**, respectivamente. Corregir primero el **pack de tres repuestos** ([`CAR-002-PACK3`](lib/commerce/seed.ts:847)), la **calificación de reseñas** ([`getPublishedReviewsAndSummary`](lib/commerce/engine.ts:7238) / [`computeSimulation357Stats`](lib/reviews/simulation-357.ts:563)) y el **mensaje de contraentrega** ([`ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:483) / [`FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx:65) / [`app/policies/[handle]/page.tsx`](app/policies/[handle]/page.tsx:1)).

Recorrí la portada ([`app/page.tsx`](app/page.tsx:1)), el catálogo ecológico ([`app/collections/[handle]/page.tsx`](app/collections/[handle]/page.tsx:1)), la búsqueda ([`app/search/page.tsx`](app/search/page.tsx:1)), las fichas del filtro y el cartucho ([`components/products/ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:1)), un carrito con ambos ([`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:1) / [`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx:1)), el checkout ([`app/checkout/page.tsx`](app/checkout/page.tsx:1)), las reseñas ([`app/resenas/page.tsx`](app/resenas/page.tsx:1)), distribuidores ([`app/distribuidores/page.tsx`](app/distribuidores/page.tsx:1)), rastreo ([`app/rastrear/page.tsx`](app/rastrear/page.tsx:1)) y las políticas de envío y devoluciones ([`app/policies/[handle]/page.tsx`](app/policies/[handle]/page.tsx:1)). Observé la tienda pública sin iniciar sesión, suministrar datos personales, enviar formularios ni efectuar pagos, y contrasté cada pantalla con el código fuente y la base de datos relacional (`Filtros-Agua` en Neon PostgreSQL). Los precios promocionales de este informe son propuestas sujetas a validación de costos y márgenes reales del equipo de VIDECOL.

---

## 1. Precios que probaría

| Referencia | Precio público observado | Bono piloto (`VIDECOL5` · 5 %) | Precio final con cupón |
| --- | --- | --- | --- |
| Filtro individual con cartucho incluido · [`FIL-001-IND`](lib/commerce/seed.ts:679) | `$300.000 COP` | `-$15.000 COP` | **`$285.000 COP`** |
| Cartucho de recambio individual · [`CAR-001-UNI`](lib/commerce/seed.ts:827) | `$40.000 COP` | `-$2.000 COP` | **`$38.000 COP`** |
| Un filtro y un recambio adicional (`FIL-001-IND` + `CAR-001-UNI`) | `$340.000 COP` | `-$17.000 COP` | **`$323.000 COP`** |

### Por qué elegir este piloto
- `$304.999` dejaría el filtro `$4.999` por encima de lo que el cliente puede pagar hoy (`$300.000`).
- Con las otras cifras planteadas, `$319.900` menos `$20.000` da `$299.900` y `$42.900` menos `$3.000` da `$39.900`. En ambos casos, el cliente ahorraría apenas `$100 COP` frente al precio público vigente.
- El **5 % (`VIDECOL5`)** sobre `$300.000` y `$40.000` permite explicar de inmediato el ahorro real en pesos (`$15.000`, `$2.000` y `$17.000` en compra combinada) y medir si compensa financiarlo.

### Lo que ya anuncia la tienda (Cumplimiento SIC · Circular Única, Título II)
- La ficha del filtro ([`lib/commerce/seed.ts`](lib/commerce/seed.ts:685)) muestra `$349.000` como precio anterior (`compareAtPrice`) y `$300.000` de venta (`sellingPrice`).
- El cartucho ([`lib/commerce/seed.ts`](lib/commerce/seed.ts:833)) muestra `$52.000` como `compareAtPrice` y `$40.000` como `sellingPrice`.
- El historial comercial que respalde esos precios tachados está pendiente de revisión documental. Durante el piloto se recomienda mostrar dos importes claros: **«Precio sin cupón»** y **«Con VIDECOL5»** (desactivando `compareAtPrice` sin soporte histórico o verificando su historial previo antes de usar «Antes» o anunciar ahorro).
- Toda promoción debe fijar y publicar: fecha de inicio y fin reales, SKUs elegibles, condiciones de acumulación y unidades disponibles si se limita por existencias, conforme a la **Circular Única de la Superintendencia de Industria y Comercio (SIC), Título II (Publicidad con incentivos)**.

### Pack de tres (`CAR-002-PACK3`) y Pack Familiar (`KIT-001-FAM`)
- **Pack de tres cartuchos ([`CAR-002-PACK3`](lib/commerce/seed.ts:847)):** Actualmente se ofrece a **`$130.000 COP`** (`purchaseCost: $48.000`). Sin embargo, tres cartuchos individuales (`3 × $40.000`) cuestan **`$120.000 COP`** hoy y **`$114.000 COP`** con el bono `VIDECOL5`. Es decir, el pack de 3 cuesta hoy `$10.000` más que comprar 3 unidades sueltas.
  - **Propuesta:** Probar **`$109.900 COP`** por el pack de 3 unidades, sin acumular el cupón `VIDECOL5`, si deja margen. Equivale a **`$36.633 COP`** por cartucho y mejora el precio de tres unidades con cupón en **`$4.100 COP`**.
- **Pack Familiar ([`KIT-001-FAM`](lib/commerce/seed.ts:699)):** Actualmente se ofrece a **`$370.000 COP`** con el título `"Pack Familiar (Filtro + 2 Cartuchos)"`, mientras que su lista de materiales BOM ([`lib/commerce/seed.ts`](lib/commerce/seed.ts:717)) incluye `1 × FIL-001-IND` (que ya trae 1 cartucho instalado) + `2 × CAR-001-UNI` (2 cartuchos adicionales = **3 cartuchos en total: 1 instalado + 2 repuestos adicionales**, valor suelto `$300.000 + $80.000 = $380.000`).
  - **Propuesta:** Confirmar y explicitar en el título y ficha cuántos cartuchos totales incluye: **«Pack Familiar: 1 Filtro con cartucho instalado + 2 cartuchos de repuesto adicionales (3 cartuchos en total · 9.000 L)»**, comparando exactamente el mismo contenido y mostrando el número de cartuchos totales y de repuestos.

### Condiciones del bono `VIDECOL5`
- **Regla única en el servidor ([`evaluateDiscountCode`](lib/commerce/engine.ts:1657)):**
  - Un uso del código `VIDECOL5` por pedido, aplicado exclusivamente al subtotal de todas las unidades de los dos SKU individuales elegibles: **`FIL-001-IND`** y **`CAR-001-UNI`**.
  - **Exclusiones estrictas:** Excluir packs (`KIT-001-FAM`, `CAR-002-PACK3`, variantes con `unitsPerPack > 1` o `isBundle`), tarifas mayoristas (`isWholesale: true` / NIT con tarifa B2B), flete (`shippingCostCop`) y acumulación con otros cupones.
  - El **5 %** se calcula sobre el precio efectivo de las líneas elegibles con una sola función autoritativa en [`lib/commerce/engine.ts`](lib/commerce/engine.ts:1657) y se refleja de forma idéntica en ficha, carrito, checkout, orden, pasarela, reembolso, correo e informes.
  - Mantener visibles las condiciones y los estados de cupón: **aplicado**, **vencido**, **no acumulable con packs/mayorista** o **incompatible**.

### Límite económico y margen por pedido
- Antes de activar el piloto en producción, calcular por separado el margen de contribución de:
  1. Un filtro individual (`FIL-001-IND` a `$285.000` con envío gratis).
  2. Un cartucho suelto (`CAR-001-UNI` a `$38.000` con envío gratis).
  3. El pack de tres (`CAR-002-PACK3` a `$109.900` con envío gratis).
- Fórmula de margen neto por pedido:
  $$\text{Margen de Contribución} = \text{Ingresos Netos (sin IVA ni reembolsos)} - \text{Costo en Bodega} - \text{Empaque} - \text{Comisión Pasarela} - \text{Costo Interno Transportadora} + \text{Flete Cobrado}$$
- Un pedido de un solo cartucho (`$38.000` bruto, `~$31.933` sin IVA, costo de producto `$16.000` + flete interno `$12.500–$15.200` + comisión pasarela) deja un margen estrecho si incluye envío nacional subsidiado. Si no cubre el margen mínimo que defina VIDECOL, mantener el cartucho individual en `$40.000` o aplicar el incentivo de `VIDECOL5` / envío gratis en compra combinada (`Filtro + Repuesto` o a partir de 2 unidades de cartucho), actualizando las condiciones publicadas.

---

## 2. Hallazgos de la tienda pública y mapeo técnico en el código

| Prioridad y pantalla | Qué observé en la tienda y en el código (`6b25263`) | Cambio exacto y comprobación por archivo |
| --- | --- | --- |
| **Alta · Portada y ficha del filtro** | El CTA principal para comprar el purificador lleva al catálogo general (`/products`). La portada ([`ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:483) y [`FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx:65)) dice «Pagas al recibir», mientras que el checkout exige pagar primero el envío en contraentrega (`COD_SHIPPING_PREPAID`). En [`app/policies/[handle]/page.tsx`](app/policies/[handle]/page.tsx:1) el flete prepagado se presenta como opcional. | Enlazar el CTA principal del filtro con `/products/quavite-chrome-pro` (`FIL-001-IND`). Mostrar desde portada y ficha: **«Envío gratis pagando en línea. En contraentrega pagas el envío hoy y los productos al recibir»**. Alinear [`app/policies/[handle]/page.tsx`](app/policies/[handle]/page.tsx:1) (`shipping`) con la misma regla obligatoria de flete anticipado en contraentrega. |
| **Alta · Fichas y packs** | En [`lib/commerce/seed.ts`](lib/commerce/seed.ts:853), el pack de tres (`CAR-002-PACK3`) cuesta `$130.000` (`$10.000` más caro que 3 unidades individuales de `$40.000`). El nombre del pack familiar (`KIT-001-FAM`, `$370.000`, línea 702) dice «Filtro + 2 Cartuchos» sin aclarar si son 2 en total o 2 adicionales al incluido en el filtro. | En [`lib/commerce/seed.ts`](lib/commerce/seed.ts:702) y [`ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:1), mostrar contenido exacto, precio por unidad y ahorro comprobable: Pack de 3 a `$109.900` (`$36.633/ud`, ahorras `$10.100` vs 3 individuales) y Pack Familiar explicando `1 cartucho instalado + 2 repuestos adicionales (3 cartuchos en total · 9.000 L)`. |
| **Alta · Reseñas** | La página mostró 357 valoraciones y promedio `4,9`. El desglose visible (300 de 5★, 40 de 4★, 15 de 3★, 1 de 2★ y 1 de 1★) suma `1.708` puntos (`1708 / 357 = 4,7843 → 4,8`). En [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7286) y [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts:573) existe un redondeo forzado `rawAvg >= 4.75 ? 4.9 : Number(rawAvg.toFixed(1))`. | Eliminar el override `rawAvg >= 4.75 ? 4.9` en [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7286) y [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts:573), usando siempre `Number(rawAvg.toFixed(1))` calculado de la misma consulta que genera las barras y el conteo total. Mantener «Compra verificada» exclusivamente cuando `verifiedPurchase === true` con orden y SKU reales en `db.orders`. |
| **Alta · Publicidad técnica del filtro** | La portada ([`ManufacturingSection.tsx`](components/sections/ManufacturingSection.tsx:49)) y fichas ([`lib/commerce/seed.ts`](lib/commerce/seed.ts:740)) anuncian `2 L/min` y atribuyen reducción del `99,9 %` a varios contaminantes. El catálogo del fabricante Geyser para la referencia `61005` (Geyser Euro) indica un caudal óptimo de filtración de **hasta `0,5 L/min`**. | Actualizar [`lib/commerce/seed.ts`](lib/commerce/seed.ts:601), [`ManufacturingSection.tsx`](components/sections/ManufacturingSection.tsx:49) y [`lib/shopify/mock.ts`](lib/shopify/mock.ts:81) para publicar las cifras documentadas del fabricante Geyser ref. `61005` (**caudal óptimo de filtración hasta `0,5 L/min`**, capacidad `3.000 L`, retención documentada por sustancia y ensayo), separando la demostración visual del desempeño sanitario certificado. |
| **Alta · Consentimiento y email** | En [`app/checkout/page.tsx`](app/checkout/page.tsx:144), `marketingConsent` inicia en `true` (casilla pre-marcada) pero la etiqueta ([`app/checkout/page.tsx`](app/checkout/page.tsx:1671)) solo menciona avisos operativos de pedido y guía (`id="marketing-consent"`). | Separar en [`app/checkout/page.tsx`](app/checkout/page.tsx:144) las notificaciones operativas del pedido/guía (inherentes a la ejecución contractual) de la casilla comercial opcional **desmarcada por defecto (`false`)**: *«Quiero que VIDECOL me recuerde por correo los productos que deje en mi carrito. Puedo cancelar estos recordatorios cuando quiera»*. Guardar en `db.abandonedCarts` alcance, fecha/hora ISO, versión del texto legal y estado de baja. |
| **Media · Carrito y checkout** | El campo de código promocional solo aparece en `/checkout`. Con 1 filtro + 1 cartucho (`$340.000`) y bono `VIDECOL5` (`-$17.000`), la mercancía queda en `$323.000`. En contraentrega con flete cotizado (ej. `$15.200`), el total es `$338.200`: `$15.200` pagas hoy y `$323.000` pagas al recibir. | Añadir botón/campo **«Aplicar bono»** en ficha ([`ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:1)) y carrito ([`CartDrawer.tsx`](components/cart/CartDrawer.tsx:1) / [`CartPageClient.tsx`](components/cart/CartPageClient.tsx:1)) persistiendo el código en sesión hasta `/checkout`. Mostrar desglose: Subtotal productos, Descuento (`VIDECOL5`), Envío cotizado, **«Pagas hoy»** y **«Pagas al recibir»**. |
| **Media · Contacto y marca** | Hay menciones residuales a `Quavite` en [`FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx:61), [`CartDrawer.tsx`](components/cart/CartDrawer.tsx:53) y [`CartPageClient.tsx`](components/cart/CartPageClient.tsx:40). El enlace flotante de WhatsApp ([`WhatsAppFloat.tsx`](components/ui/WhatsAppFloat.tsx:1)) usa un número por defecto si no está definido en entorno. | Reemplazar las menciones visibles de `Quavite` por **`VIDECOL`**, actualizar el mensaje de consulta del filtro a **«Hola, VIDECOL. Quiero saber si este filtro sirve para mi grifo»** y conservar redirecciones 308 si se actualiza algún slug histórico. |
| **Media · Línea ecológica y distribuidores** | En [`lib/commerce/seed.ts`](lib/commerce/seed.ts:950) se ofrece un «Paquete x 50 Kits» de cubiertos compostables a `$500 COP`, lo que genera ambigüedad entre el precio de 1 kit individual (`$500 / kit`) y el paquete de 50 kits (`$25.000 / paquete x 50`). | Aclarar en [`lib/commerce/seed.ts`](lib/commerce/seed.ts:950) y en las tarjetas de la línea ecológica el **precio por empaque** y el **precio por unidad** (ej. `$25.000 COP Paquete × 50 kits ($500 COP por unidad)` o `$500 COP Kit individual`), materiales y condiciones documentadas de compostaje. Separar el CTA **«Cotizar por volumen / Solicitar precio por caja»** del bono minorista `VIDECOL5`. |
| **Media · Búsqueda y migración SEO** | Una copia indexada anterior de `/product/filtro-de-agua` mostraba `$150.000` con otro título. En vivo el filtro `FIL-001-IND` cuesta `$300.000` en `/products/quavite-chrome-pro`. | Configurar redirección permanente en [`next.config.ts`](next.config.ts:1) para rutas antiguas (`/product/filtro-de-agua` → `/products/quavite-chrome-pro`), alinear [`app/sitemap.ts`](app/sitemap.ts:1), metadatos OpenGraph/JSON-LD y precios para evitar discrepancias entre anuncios, resultados indexados y ficha de destino. |
| **Posventa y admin** | Confirmación, `/rastrear` y `/admin` deben reflejar exactamente los mismos importes de descuento, **«Pagas hoy»** y **«Pagas al recibir»**, y el historial del cupón y consentimiento con control de acceso por rol (RBAC). | Ya implementada la paridad de **«Pagas hoy»** y **«Pagas al recibir»** en `/checkout`, `/rastrear` y `/admin` en la rama `sec/videcol-checkout-e2e-audit-20261124`; extender la trazabilidad en `/admin` para mostrar código de bono redimido, versión de consentimiento de carrito y atribución sin duplicar ventas. |

---

## 3. Textos que pondría primero (Original vs. Propuesto por Ruta)

| Dónde (Ruta / Componente) | Texto original observado (`6b25263`) | Texto propuesto para el piloto |
| --- | --- | --- |
| **Portada** ([`app/page.tsx`](app/page.tsx:1) / [`ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:470) / [`FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx:64)) | «Agua pura en tu grifo hoy. Pagas al recibir en casa.» · CTA «Explorar Catálogo» (`/products`) | **«Filtro de agua para tu grifo, con cartucho reemplazable. Comprueba la compatibilidad de tu llave y mira qué incluye el kit.»** · Subtexto: **«Envío gratis pagando en línea. En contraentrega pagas el envío hoy y los productos al recibir.»** · Botones: **«Ver el filtro»** (`/products/quavite-chrome-pro`) y **«Comprobar compatibilidad»** (`#compatibilidad`). |
| **Ficha del filtro, durante el piloto** ([`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:1) / [`ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:1)) | `$300.000 COP` (Antes `$349.000 COP`) · Botón «Agregar al carrito» | **`$285.000 COP con VIDECOL5`** · **«Precio sin cupón $300.000. Ahorras $15.000 en el kit individual.»** · Subtexto de envío: **«Envío gratis pagando en línea. En contraentrega pagas el envío hoy y los productos al recibir.»** · Botón: **«Aplicar bono y agregar»**. |
| **Ficha del repuesto** (`/products/cartucho-aragon-multietapa` / [`ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:1)) | `$40.000 COP` (Antes `$52.000 COP`) · Pack Anual 3 Unidades `$130.000 COP` | **«Cartucho Aragon para Geyser Euro. $38.000 COP con VIDECOL5. Precio sin cupón $40.000.»** · Botón: **«Agregar mi repuesto»**. (Para el Pack de 3 unidades: **`$109.900 COP · $36.633 por cartucho · No acumulable con cupón`**). |
| **Recomendación complementaria (Cross-sell)** ([`ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx:1) / [`CartDrawer.tsx`](components/cart/CartDrawer.tsx:1)) | Sin bloque explícito de aclaración sobre cartucho incluido + repuesto opcional | **«¿Quieres un cartucho adicional? El kit individual ya incluye uno. Añade un repuesto por $38.000 con el bono.»** (Elección 100 % voluntaria del comprador, sin pre-seleccionar). |
| **Carrito y checkout** ([`CartDrawer.tsx`](components/cart/CartDrawer.tsx:1) / [`CartPageClient.tsx`](components/cart/CartPageClient.tsx:1) / [`app/checkout/page.tsx`](app/checkout/page.tsx:1)) | Campo de cupón solo en `/checkout`; sin botón directo en carrito | **«Bono VIDECOL5 aplicado. Ahorraste $17.000»** (o el 5 % de las unidades elegibles). Mostrar línea de descuento, precio de los productos, flete cotizado, **«Pagas hoy»** y **«Pagas al recibir»**. |
| **Línea ecológica** (`/collections/ecological-products` / [`lib/commerce/seed.ts`](lib/commerce/seed.ts:889)) | «Paquete x 50 Kits» a `$500 COP`; promesas generales en tarjetas | **«Elige el empaque y consulta cuánto cuesta cada unidad»**. Para negocios: **«Solicitar precio por caja»** (`/distribuidores`). Mostrar materiales acreditados (fibra de bagazo / recubrimiento vegetal PLA) y condiciones documentadas de compostaje por SKU. |

---

## 4. Recuperación de carritos por correo (Cumplimiento Ley 2300 de 2023 y Ley 1581 de 2012)

```mermaid
flowchart TD
  A[Cliente ingresa correo en Checkout] --> B{Marcó casilla opcional de recordatorios?}
  B -- No --> C[Solo notificaciones operativas si confirma pedido]
  B -- Sí --> D[Guardar consentimiento con fecha, versión legal y alcance]
  D --> E[2 horas de inactividad]
  E --> F{Elegible? Sin pedido, sin transferencia pendiente, sin baja, con stock}
  F -- Sí --> G{Dentro de horario Ley 2300 Bogota? L-V 07:00-19:00 o Sab 08:00-15:00}
  G -- No --> H[Programar para siguiente ventana hábil permitida]
  G -- Sí --> I[Enviar Primer Correo: Tu selección en VIDECOL]
  I --> J[48 horas después en día permitido distinto]
  J --> K{Sigue elegible y con stock?}
  K -- Sí --> L[Enviar Segundo Correo: Compatibilidad de grifo / repuesto sin subir descuento]
  K -- No --> M[Cancelar o suspender campaña]
```

1. **Consentimiento propuesto, desmarcado por defecto (`false`):**
   - Texto exacto de la casilla opcional en [`app/checkout/page.tsx`](app/checkout/page.tsx:1671):
     > *«Quiero que VIDECOL me recuerde por correo los productos que deje en mi carrito. Puedo cancelar estos recordatorios cuando quiera.»*
   - Separado de la compra, de las notificaciones operativas del estado del pedido/guía y del consentimiento de analítica.
   - Persistir en el registro del carrito ([`lib/commerce/abandoned-carts.ts`](lib/commerce/abandoned-carts.ts:1)): `marketingConsent: boolean`, `consentTimestampIso`, `consentTextVersion: "VIDECOL-CART-OPTIN-2026-11-24"`, `consentScope: "CART_RECOVERY_EMAIL"`, y `unsubscribedAt`.
2. **Cuándo enviar (Horario legal en Colombia — Ley 2300 de 2023, arts. 3 y 5; Ley 1581 de 2012, art. 9; RNE CRC):**
   - **Primer correo:** tras **2 horas** de inactividad.
   - **Segundo correo:** **48 horas** después del primer envío, en un día permitido distinto.
   - **Ventana horaria oficial de Bogotá (`America/Bogota`, UTC-5):**
     - **Lunes a viernes:** `07:00` a `19:00`.
     - **Sábados:** `08:00` a `15:00`.
     - **Domingos y festivos en Colombia:** excluidos (`0` envíos).
   - Si el cumplimiento de las 2 h o 48 h cae fuera de la ventana permitida, el motor pospone el envío hasta la apertura de la siguiente ventana hábil y **revalida la elegibilidad justo antes de enviar**.
3. **Contenido de los correos:**
   - **Primer correo (2 h):**
     - **Asunto:** `Tu selección en VIDECOL`
     - **Cuerpo:** `Guardaste estos productos en tu carrito. Puedes volver para revisar sus precios y elegir cómo recibirlos.`
     - Muestra únicamente los artículos elegidos con stock disponible. Si el bono público `VIDECOL5` sigue vigente y aplica a los SKU del carrito, indica el ahorro real en pesos.
     - **Botón:** `Volver a mi carrito` · **Pie obligatorio:** `Cancelar estos recordatorios` (enlace firmado de baja en 1 clic `/api/v1/cart/unsubscribe`).
   - **Segundo correo (+48 h en día permitido distinto):**
     - **Si el carrito incluye un filtro (`FIL-001-IND`):**
       - **Asunto:** `¿Este filtro sirve para tu grifo?`
       - **Cuerpo:** `Revisa qué tipo de llave tienes y qué adaptadores incluye el kit antes de decidir.`
       - **Botones:** `Ver compatibilidad` y `Volver a mi carrito`.
     - **Si el carrito solo incluye cartuchos (`CAR-001-UNI`):**
       - **Asunto:** `Comprueba si este repuesto corresponde a tu filtro`
       - **Cuerpo:** `Verifica que tu purificador sea el modelo de grifo Geyser Euro antes de pedir tu recambio Aragon.`
     - **Regla comercial:** No ofrecer un descuento mayor por esperar al segundo mensaje.
4. **Cuándo detener o suspender:**
   - **Cancelar definitivamente** al: confirmar una compra pagada, retirar el consentimiento, solicitar la baja (`unsubscribe`) o registrar un rebote permanente (`hard bounce`).
   - **Suspender** ante:
     - Una **transferencia pendiente de verificación** (`paymentProvider === "MANUAL_TRANSFER"` en estado `pending` o `on_hold`).
     - Un **pedido contraentrega ya registrado** (`COD_SHIPPING_PREPAID` o histórico).
     - Un **pago en pasarela cuyo resultado aún se desconoce** (reserva de 30 minutos aún activa).
   - **No prometer una reserva de 30 minutos que ya venció.** Al abrir el enlace privado de recuperación (`/api/v1/cart/recover`), el servidor revalida stock disponible real, precio vigente y validez del bono `VIDECOL5` **sin crear un pedido**.

---

## 5. Cómo decidir si la campaña funciona y matriz de pruebas en Preview

- **Indicador principal:** **Margen de contribución por sesión elegible**, después de descuentos, costos variables (producto, empaque, comisión de pasarela, flete interno menos flete cobrado) y devoluciones.
- **Indicadores complementarios:** Pedidos efectivamente cobrados, unidades vendidas, ticket medio, porcentaje de compradores de filtro que agregan cartucho de repuesto (`attach rate`), y tasa de contraentregas entregadas vs. devueltas.
- **Grupo de control en recuperación de carritos:** Comparar la conversión y margen neto de los carritos elegibles con consentimiento que reciben los recordatorios frente a un grupo de control elegible, atribuyendo cada pedido una sola vez.

| Prueba | Resultado esperado en Preview |
| --- | --- |
| **Un filtro y un recambio (`FIL-001-IND` + `CAR-001-UNI`)** | `$340.000` sin bono, `$17.000` de descuento con `VIDECOL5` y `$323.000` de mercancía neta. Mismo importe en ficha, carrito, checkout, orden y notificación. |
| **Pago en línea y contraentrega con anticipo** | Wompi, Mercado Pago y transferencia (`Nequi`, `Llave`, `DaviPlata`, `Bancolombia`) cobran `$323.000` (`Pagas hoy: $323.000`, `Pagas al recibir: $0`, envío gratis). En contraentrega con flete cotizado (ej. `$15.200`), la pasarela cobra hoy solo el flete (`Pagas hoy: $15.200`) y la guía cobra el valor de mercancía descontado (`Pagas al recibir: $323.000`, total `$338.200`). |
| **Carrito mixto, cantidades y exclusiones** | `VIDECOL5` aplica solo sobre unidades de `FIL-001-IND` y `CAR-001-UNI`. Excluye packs (`CAR-002-PACK3`, `KIT-001-FAM`), tarifas mayoristas y flete. Segundo clic, regreso de WhatsApp, refresco y reintentos no duplican el bono ni el pedido (`checkoutIdempotencyKey`). |
| **Pago posterior a la orden o devolución parcial** | La orden conserva el precio aceptado y el descuento por línea. Un reembolso por pasarela respeta el precio realmente pagado por línea y el tope de dinero efectivamente recibido por la pasarela (`getMaxGatewayRefundableAmountCop`). |
| **Recuperación de un abandono** | Solo con casilla de consentimiento comercial marcada voluntariamente y stock disponible, máximo 1 correo por etapa (2 h y +48 h) dentro del horario legal de Bogotá (L-V 7:00–19:00, Sáb 8:00–15:00). Comprar, darse de baja o tener transferencia/pago pendiente cancela o suspende el envío. |
| **Móvil (360–390 px), admin y métricas** | A `360–390 px`, el bono `VIDECOL5` se aplica con 1 toque sin ocultar el total ni chocar con el botón flotante de WhatsApp (`bottom-24`). El admin distingue redenciones, intentos sin pagar, transferencias pendientes de verificación, fletes recaudados y ventas cobradas. |

---

## 6. Estado actual de la Auditoría End-to-End del Checkout (Base verificada en rama `sec/videcol-checkout-e2e-audit-20261124`)

Como base indispensable para que el piloto de marketing y precios opere con exactitud financiera y de inventario, en la rama `sec/videcol-checkout-e2e-audit-20261124` (partida desde el commit `6b25263`) ya fueron implementadas y verificadas con **39/39 pruebas TAP (`npm test`)**, **`npx tsc --noEmit`** y **`npm run build`** las siguientes garantías del checkout:

| Escenario | Resultado esperado | Resultado observado | Evidencia | Commit / Rama | Estado |
| --- | --- | --- | --- | --- | --- |
| **1. Desglose «Pagas hoy» y «Pagas al recibir»** | Mostrar por separado cuánto paga hoy el cliente y cuánto paga al recibir en `/checkout`, confirmación, `/rastrear`, `/admin` y CSV. | En `ONLINE_WOMPI`, `ONLINE_MP` y `ONLINE_TRANSFER`: `Pagas hoy = Total`, `Pagas al recibir = $0` (Envío gratis). En `COD_SHIPPING_PREPAID` (`$300k` + `$15k`): `Pagas hoy = $15.000`, `Pagas al recibir = $300.000`. | [`app/checkout/page.tsx`](app/checkout/page.tsx:582), [`app/rastrear/page.tsx`](app/rastrear/page.tsx:201), [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:3148), Subtest 30. | Base `6b25263` → rama `sec/videcol-checkout-e2e-audit-20261124` | **Corregido y verificado en código (39/39 tests)** |
| **2. Bloqueo de `COD_FULL_ON_DELIVERY` para pedidos nuevos** | Bloquear pedidos nuevos con contraentrega total sin anticipo en tienda, admin y server actions; conservar consulta histórica y pedir opción activa si un borrador antiguo la guardó. | `createCheckoutOrder` con `enforceActiveModalitiesOnly: true` y `adminUpdateCodSettingsAction` rechazan `COD_FULL_ON_DELIVERY`. Si `sessionStorage` tenía esa opción, `/checkout` muestra alerta y exige elegir una de las 4 modalidades activas. | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:1796), [`app/actions/commerce.ts`](app/actions/commerce.ts:2834), [`app/checkout/page.tsx`](app/checkout/page.tsx:251), Subtest 30. | Base `6b25263` → rama `sec/videcol-checkout-e2e-audit-20261124` | **Corregido y verificado en código (39/39 tests)** |
| **3. Reloj de reserva 30m (`29:59` vs `30:00`) sin abrir `/admin`** | En `ONLINE_WOMPI` y `ONLINE_MP`, con 1 última unidad, a `29:59` sigue reservada; a `30:00` vuelve a estar disponible aunque nadie abra `/admin`, y el intento abandonado suma `$0` a ventas cobradas. | `getVariantAvailableStock(db, variantId, whId, nowMs)` evalúa `Date.parse(r.expiresAt) <= nowMs` en tiempo real y `createCheckoutOrder` libera reservas vencidas al instante. A `29:59` stock disponible = `0`; a `30:00` stock disponible = `1` sin abrir `/admin`. | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:284), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:3592), Subtest 30 (`t29m59s` vs `t30m00s`). | Base `6b25263` → rama `sec/videcol-checkout-e2e-audit-20261124` | **Corregido y verificado en código (39/39 tests)** |
| **4. Transferencia en los 4 canales (`NEQUI`, `LLAVE_BREB`, `DAVIPLATA`, `BANCOLOMBIA`)** | Envío gratis (`$0`), sin redirección a `/checkout/pasarela`, resumen con número de orden, canal elegido, destinatario (`VIDECOL PRODUCTOS ECOLÓGICOS SAS · NIT 901.674.642`), monto exacto, plazo de 30m, reapertura del pedido, **solo las instrucciones del canal elegido**, botón **«Enviar comprobante por WhatsApp»** y texto **«Verificaremos el abono antes de despachar tu pedido»**. | Confirmado en los 4 canales. El resumen muestra exclusivamente las instrucciones del canal seleccionado, permite reabrir el pedido pendiente en `/checkout` y `/rastrear`, incluye Bancolombia en filtros/botones/notificaciones y etiqueta el pedido con **«Transferencia pendiente de verificación»**. | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:104), [`app/checkout/page.tsx`](app/checkout/page.tsx:23), [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:2715), Subtest 30. | Base `6b25263` → rama `sec/videcol-checkout-e2e-audit-20261124` | **Corregido y verificado en código (39/39 tests)** |
| **5. Conciliación estricta de transferencias y bloqueo de guía** | Solo personal con permiso financiero (`assertPaymentReconciliationPermission`) confirma el abono; registra quién, cuándo, importe y referencia bancaria. Monto distinto o referencia duplicada deja el pedido en `on_hold` y bloquea la guía. | `reconcileManualTransferPayment` bloquea roles sin permiso financiero (`WAREHOUSE_OPERATOR`), retiene en `on_hold` (`ON_HOLD_REVIEW`) ante diferencia de monto o referencia bancaria repetida, y aprueba solo cuando monto y referencia única coinciden. | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:1264), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:3669), Subtest 30. | Base `6b25263` → rama `sec/videcol-checkout-e2e-audit-20261124` | **Corregido y verificado en código (39/39 tests)** |
| **6. Contraentrega `$300.000` mercancía + `$15.000` envío (`COD_SHIPPING_PREPAID`)** | `Pagas hoy: $15.000` (`1.500.000` centavos en Wompi) y `Pagas al recibir: $300.000`. Guía bloqueada sin flete; al pagar flete, la guía cobra `$300.000`; reembolso por pasarela limitado a `$15.000` menos reembolsos previos. | Verificado de extremo a extremo: Wompi cobra `1.500.000` centavos, la guía de Coordinadora registra `collectibleBalanceCop = 300.000`, `getMaxGatewayRefundableAmountCop` limita el reembolso online a `$15.000`, y la liquidación lleva `remainingBalanceOnDeliveryCop` a `$0`. | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:4380), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:8796), Subtest 29 y Subtest 30. | Base `6b25263` → rama `sec/videcol-checkout-e2e-audit-20261124` | **Corregido y verificado en código (39/39 tests)** |
| **7. Idempotencia de checkout (`checkoutIdempotencyKey`) y concurrencia** | Doble toque o reintento tras pérdida de conexión recupera el mismo pedido sin duplicar reserva; 2 instancias simultáneas por la última unidad aprueban 1 y rechazan 1. | `createCheckoutOrder` deduplica por `checkoutIdempotencyKey` devolviendo la misma orden y reserva; `SELECT ... FOR UPDATE` en PostgreSQL serializa compras concurrentes de la última unidad. | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:1770), [`app/checkout/page.tsx`](app/checkout/page.tsx:480), Subtest 6, Subtest 29 y Subtest 30. | Base `6b25263` → rama `sec/videcol-checkout-e2e-audit-20261124` | **Corregido y verificado en código (39/39 tests)** |
| **8. Permisos RBAC (Santi `OWNER`, Cristian y Jennifer `ADMIN_PRO`, operador de bodega)** | Santi único `OWNER`; Cristian y Jennifer (`ADMIN_PRO`) concilian pagos sin poder tomar control ni eliminar la cuenta de Santi; operador de bodega solo ve su bodega y no confirma abonos. | Verificado en `assertPaymentReconciliationPermission`, `deleteStaffAccount`, `upsertStaffAccount` y `filterAdminSnapshotForSession`. | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:1264), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7679), Subtest 29 y Subtest 30. | Base `6b25263` → rama `sec/videcol-checkout-e2e-audit-20261124` | **Corregido y verificado en código (39/39 tests)** |

---

## 7. Hoja de Ruta de Implementación para el Piloto de Marketing (`VIDECOL5`)

1. **Regla única en servidor para el bono `VIDECOL5` y ajuste de Packs ([`lib/commerce/seed.ts`](lib/commerce/seed.ts) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts)):**
   - Configurar en seed/preview el cupón `VIDECOL5` (5 % de descuento exclusivo sobre los SKU individuales elegibles `FIL-001-IND` y `CAR-001-UNI`, dejando `$300.000 → $285.000` y `$40.000 → $38.000`, y `$340.000 → $323.000` en combo).
   - Excluir en [`evaluateDiscountCode`](lib/commerce/engine.ts:1657) los packs (`CAR-002-PACK3`, `KIT-001-FAM`, `unitsPerPack > 1` o `isBundle`), las órdenes mayoristas (`isWholesale`) y el flete.
   - Ajustar en preview el precio del pack de 3 cartuchos (`CAR-002-PACK3`) de `$130.000` a **`$109.900 COP`** (`$36.633/ud`) y detallar el contenido exacto del Pack Familiar (`KIT-001-FAM`: 1 cartucho instalado + 2 repuestos adicionales = 3 cartuchos en total).
2. **Exactitud matemática de reseñas y especificaciones técnicas Geyser ref. `61005` ([`lib/commerce/engine.ts`](lib/commerce/engine.ts), [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts), [`lib/commerce/seed.ts`](lib/commerce/seed.ts), [`components/sections/ManufacturingSection.tsx`](components/sections/ManufacturingSection.tsx)):**
   - Eliminar el redondeo forzado `rawAvg >= 4.75 ? 4.9` para que el promedio, las barras y el conteo provengan exactamente del mismo cálculo matemático (`Number(rawAvg.toFixed(1))`, mostrando `4,8` para 1.708 puntos / 357 reseñas).
   - Actualizar la especificación de caudal del filtro Geyser Euro ref. `61005` a **caudal óptimo de filtración de hasta `0,5 L/min`** conforme al catálogo oficial del fabricante.
3. **Alineación de textos comerciales, botones «Aplicar bono», marca VIDECOL y línea ecológica ([`app/page.tsx`](app/page.tsx), [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx), [`components/sections/FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx), [`components/products/ProductPurchaseForm.tsx`](components/products/ProductPurchaseForm.tsx), [`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx), [`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx), [`app/policies/[handle]/page.tsx`](app/policies/[handle]/page.tsx)):**
   - Enlazar el CTA principal del filtro en portada directamente con `/products/quavite-chrome-pro` y mostrar la regla clara: *«Envío gratis pagando en línea. En contraentrega pagas el envío hoy y los productos al recibir»* en portada, ficha y política de envíos.
   - Añadir el botón **«Aplicar bono»** en ficha y carrito, conservando el código hasta `/checkout` con lectura limpia a `360–390 px`.
   - Eliminar menciones residuales a `Quavite`, actualizar el texto de WhatsApp a *«Hola, VIDECOL. Quiero saber si este filtro sirve para mi grifo»* y explicitar el precio por empaque y por unidad en la línea ecológica.
4. **Recuperación de carritos por correo con consentimiento desmarcado y ventana horaria Ley 2300 ([`app/checkout/page.tsx`](app/checkout/page.tsx) y [`lib/commerce/abandoned-carts.ts`](lib/commerce/abandoned-carts.ts)):**
   - Desmarcar por defecto la casilla opcional de recordatorios de carrito en `/checkout` con el texto propuesto y guardar evidencia de fecha, versión y alcance.
   - Programar el primer correo a las **2 horas** y el segundo **48 horas después** en día permitido distinto, restringidos al horario legal de Bogotá (lunes a viernes `07:00–19:00`, sábados `08:00–15:00`, sin domingos ni festivos), suspendiendo ante compra, transferencia pendiente de verificación o contraentrega registrada.
5. **Pruebas reproducibles y despliegue a Preview:**
   - Añadir pruebas automatizadas verificando el cálculo de `VIDECOL5` (`$300k → $285k`, `$40k → $38k`, combo `$340k → $323k`, exclusión de packs/mayorista/flete, contraentrega `$15.200 hoy + $323.000 al recibir`, promedio exacto de reseñas `4,8` y horario legal de recuperación de carritos) y desplegar en rama/preview.
