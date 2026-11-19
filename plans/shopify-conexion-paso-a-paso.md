# Guía Paso a Paso: Cómo Conectar Quavite (Next.js) a Shopify

Esta guía contiene todos los enlaces directos y cada paso exacto para conectar tu aplicación Next.js con tu tienda real de Shopify.

---

## Arquitectura del flujo de conexión

```mermaid
flowchart LR
    A[Usuario en tu Web Next.js] --> B[Server Actions y Catalog Cache]
    B --> C[lib/shopify/client.ts]
    C -->|Token Privado Storefront API| D[Tienda Shopify Headless]
    D -->|Productos y Colecciones| B
    D -->|checkoutUrl Seguro| E[Pasarela de Pago Oficial Shopify]
    D -->|Webhook POST /api/revalidate| B
```

---

## PASO 1: Crear o abrir tu tienda en Shopify

1. Entra al panel de administración de Shopify:
   - **Link directo:** [https://admin.shopify.com](https://admin.shopify.com)
   - *(Si aún no tienes cuenta, créala en [https://www.shopify.com/free-trial](https://www.shopify.com/free-trial))*
2. Una vez dentro de tu tienda, mira la barra de direcciones del navegador o ve a **Configuración (Settings) → Dominios (Domains)**:
   - **Link directo a Dominios:** [https://admin.shopify.com/settings/domains](https://admin.shopify.com/settings/domains)
3. Copia tu dominio interno que termina en `.myshopify.com` (por ejemplo: `quavite-store.myshopify.com`).
   - Ese valor irá en `SHOPIFY_STORE_DOMAIN` (sin `https://` y sin `/` al final).

---

## PASO 2: Instalar el canal oficial "Headless" y obtener el Token Privado

Tu proyecto usa `@shopify/hydrogen-react` con un **Private Storefront Token** de servidor (en `lib/shopify/client.ts`).

1. Instala la aplicación oficial y gratuita **Shopify Headless** desde la tienda de apps de Shopify:
   - **Link directo a la App Headless:** [https://apps.shopify.com/headless](https://apps.shopify.com/headless)
2. Haz clic en **Instalar (Install)** dentro de tu tienda de Shopify.
3. Una vez instalada, dentro de Shopify Admin haz clic en **Create storefront** (Crear escaparate).
4. En la pantalla del escaparate que acabas de crear, entra a **Storefront API** → **Manage (Gestionar)**.
5. En la sección **Private access token (Token de acceso privado)**:
   - Copia el token que empieza por `shpat_...` (o el token privado mostrado).
   - Ese valor irá en `SHOPIFY_STOREFRONT_PRIVATE_TOKEN`.
6. Verifica en esa misma pantalla que los permisos (**Permissions**) estén marcados para:
   - `Products` (Lectura de productos y variantes)
   - `Collections` (Lectura de colecciones)
   - `Checkouts` (Creación y lectura de carritos/checkouts)

> **Alternativa sin la app Headless (Custom App):**
> Si prefieres hacerlo como App a medida, entra a [https://admin.shopify.com/settings/apps/development](https://admin.shopify.com/settings/apps/development) → **Crear una aplicación** → **Configurar alcances de Storefront API** → activa `unauthenticated_read_product_listings`, `unauthenticated_read_product_inventory`, `unauthenticated_read_checkouts`, `unauthenticated_write_checkouts` → **Instalar aplicación** y copia el token de Storefront API.

---

## PASO 3: Crear los Metacampos (Metafields) para las fichas técnicas

Tu página de producto (`app/products/[handle]/page.tsx`) y tus consultas GraphQL (`lib/shopify/queries.ts`) buscan automáticamente 3 metacampos personalizados para mostrar los acordeones desplegables de cada filtro.

1. Abre la configuración de **Datos personalizados (Custom data)** en Shopify:
   - **Link directo:** [https://admin.shopify.com/settings/custom_data](https://admin.shopify.com/settings/custom_data)
2. Haz clic en **Productos (Products)** → botón **Agregar definición (Add definition)**.
3. Crea estas **3 definiciones exactas** (una por una):

| Nombre sugerido | Namespace y clave (`Namespace and key`) | Tipo (`Type`) | Storefront API access |
| :--- | :--- | :--- | :--- |
| Tecnología de Filtración | `custom.ingredients` | Texto de varias líneas (`Multi-line text`) | **Activado (Read)** |
| Guía de Instalación | `custom.feeding_guide` | Texto de varias líneas (`Multi-line text`) | **Activado (Read)** |
| Capacidad y Rendimiento | `custom.additional_information` | Texto de varias líneas (`Multi-line text`) | **Activado (Read)** |

> **Importante:** En cada uno de los 3 metacampos, asegúrate de que la opción **Acceso a Storefront API (Storefront API access)** esté **activada**.

---

## PASO 4: Crear tus Productos y Colecciones en Shopify

1. Ve a la sección de **Productos** de tu Shopify:
   - **Link directo:** [https://admin.shopify.com/products](https://admin.shopify.com/products)
2. Haz clic en **Agregar producto (Add product)** y carga tus productos.
3. Para que se conecten automáticamente con las reseñas verificadas configuradas en `lib/reviews/data.ts`, en la parte inferior de cada producto (**Listado en motores de búsqueda → Editar → Identificador URL / Handle**), usa estos handles exactos:
   - Producto 1: `quavite-chrome-pro`
   - Producto 2: `quavite-titanium-matte`
   - Producto 3: `cartucho-aragon-multietapa`
4. En cada producto, verifica 3 cosas clave en la columna derecha (**Publicación / Publishing**):
   - Estado: **Activo (Active)**.
   - Canales de venta: haz clic en los 3 puntos `...` → **Gestionar canales de venta** y marca la casilla **Headless** (además de Tienda online).
   - En la sección de variantes, asegúrate de que tengan precio e inventario disponible (o marca *"Continuar vendiendo cuando esté agotado"*).
5. Ve a **Colecciones**:
   - **Link directo:** [https://admin.shopify.com/collections](https://admin.shopify.com/collections)
   - Crea tus colecciones (por ejemplo: `faucet-systems`, `replacement-cartridges`, `family-packs`) y publícalas también en el canal **Headless**.

---

## PASO 5: Crear el archivo `.env.local` en tu proyecto

1. En la carpeta raíz de este proyecto (`/Users/santiagomunarortiz/Desktop/filtro-agua`), crea un archivo llamado `.env.local` copiando `.env.example`:
   ```bash
   cp .env.example .env.local
   ```
2. Abre `.env.local` y rellénalo con tus datos reales:

```env
# URL pública de tu web
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# ---------------- Shopify Storefront API (SOLO SERVIDOR) ----------------
SHOPIFY_STORE_DOMAIN=tu-tienda-real.myshopify.com
SHOPIFY_STOREFRONT_PRIVATE_TOKEN=shpat_pega_aqui_tu_token_privado_real
SHOPIFY_STOREFRONT_API_VERSION=2026-04

# Inventa una contraseña larga aleatoria (la usarás en el Paso 7 para los Webhooks)
SHOPIFY_REVALIDATION_SECRET=quavite_secret_987654321_xyz

# ---------------- Cuentas de Cliente Shopify (Opcional) ----------------
# Lo encuentras en: https://admin.shopify.com/settings/customer_accounts
NEXT_PUBLIC_SHOPIFY_ACCOUNT_URL=https://shopify.com/00000000/account

# ---------------- Analíticas de Shopify (Opcional) ----------------
NEXT_PUBLIC_SHOPIFY_SHOP_ID=
NEXT_PUBLIC_SHOPIFY_STOREFRONT_ID=
NEXT_PUBLIC_SHOPIFY_CHECKOUT_DOMAIN=
NEXT_PUBLIC_SHOPIFY_CURRENCY=USD
```

---

## PASO 6: Probar la conexión en tu computador

1. Reinicia el servidor de desarrollo en la terminal para que Next.js lea el nuevo `.env.local`:
   ```bash
   npm run dev
   ```
2. Abre [http://localhost:3000/products](http://localhost:3000/products).
3. Cómo saber que ya está conectado a tu Shopify real:
   - En `lib/shopify/client.ts`, la variable `isShopifyConfigured` pasará automáticamente a `true`.
   - Verás los productos que creaste en tu Shopify.
   - Al hacer clic en **Agregar al carrito** y luego en **Proceder al Pago / Finalizar Compra**, ya no verás el aviso de modo demostración, sino que el botón te llevará directamente al **Checkout seguro de tu tienda Shopify** (`https://tu-tienda-real.myshopify.com/cart/c/...`).

---

## PASO 7: Configurar Webhooks y Despliegue en Producción (Vercel)

Cuando subas tu web a internet (por ejemplo en [https://vercel.com/new](https://vercel.com/new)):

1. En **Vercel → Settings → Environment Variables**, pega las mismas variables de tu `.env.local` (cambiando `NEXT_PUBLIC_SITE_URL` por tu dominio final, ej. `https://www.quavite.com`).
2. Para que cada vez que cambies un precio o foto en Shopify tu página se actualice al segundo, entra a la configuración de **Webhooks** en Shopify:
   - **Link directo:** [https://admin.shopify.com/settings/notifications/webhooks](https://admin.shopify.com/settings/notifications/webhooks)
3. Haz clic en **Crear webhook (Create webhook)** y agrega estos eventos:
   - **Evento:** `Actualización de producto (Product update)` y `Creación de producto (Product creation)`
   - **Formato:** `JSON`
   - **URL:** `https://tu-dominio.com/api/revalidate?secret=quavite_secret_987654321_xyz` *(usando el mismo valor que pusiste en `SHOPIFY_REVALIDATION_SECRET`)*.
