# Quavite Enterprise Commerce & Operations Platform — Audit & Architecture Plan

## 1. Mandatory Project Audit (20-Point Repository Inspection)

Before writing any code, the existing workspace (`/Users/santiagomunarortiz/Desktop/filtro-agua`) was audited end-to-end:

| # | Audit Area | Current State in Repository | Assessment & Action Required |
|---|---|---|---|
| 1 | **React Architecture** | Next.js `16.4.2` (App Router, `cacheComponents: true`) with React `19.3.0` in [`package.json`](package.json:1). | Preserve all existing storefront routes (`app/page.tsx`, `app/products`, `app/collections`, `app/cart`) and add `/admin/*`, `/checkout`, and `/rastrear`. |
| 2 | **Backend Architecture** | **Important Finding:** There is **no NestJS backend** currently in the repository. Server logic lives in Next.js Server Actions ([`app/actions/cart.ts`](app/actions/cart.ts:1), [`app/actions/contact.ts`](app/actions/contact.ts:1)) and Route Handlers ([`app/api/revalidate/route.ts`](app/api/revalidate/route.ts:1)). | Either implement a dedicated NestJS API (`apps/api` or `backend/`) or an integrated Next.js + NestJS-structured modular monolith backend sharing PostgreSQL. |
| 3 | **Existing Routing** | `/`, `/products`, `/products/[handle]`, `/collections/[handle]`, `/cart`, `/search`, `/account`, `/policies/[handle]`, `/api/revalidate`. | Preserve 100% of existing routes. Add `/checkout`, `/rastrear`, `/admin/*`, and REST/WebSocket API endpoints. |
| 4 | **Authentication & Authorization** | None locally; [`app/account/page.tsx`](app/account/page.tsx:12) links externally to Shopify Customer Accounts. | Implement JWT/session RBAC (`SUPER_ADMIN`, `ADMIN`, `SALES_MANAGER`, `INVENTORY_MANAGER`, `WAREHOUSE_OPERATOR`, `SUPPORT`, `VIEWER`) + customer auth & signed tracking tokens. |
| 5 | **Database Technology** | None installed. Fallback data is in-memory TypeScript in [`lib/shopify/mock.ts`](lib/shopify/mock.ts:75). | Introduce PostgreSQL (with transactional ACID guarantees, row-level locking `SELECT ... FOR UPDATE`, and versioned migrations). |
| 6 | **ORM & Migration Strategy** | None installed. | Introduce Prisma / TypeORM / Drizzle with versioned SQL migrations and seed scripts migrating [`DEV_PRODUCTS`](lib/shopify/mock.ts:75) into real COP catalog records. |
| 7 | **Existing Product Entities** | [`Product`](lib/shopify/types.ts:32), [`ProductVariant`](lib/shopify/types.ts:18), [`ProductOption`](lib/shopify/types.ts:28), [`Collection`](lib/shopify/types.ts:55) in [`lib/shopify/types.ts`](lib/shopify/types.ts:1). | Extend with enterprise fields (UUID, SKU, `FIL-001`/`CAR-001`/`KIT-001` references, barcode/GTIN, cost, COP price, margin, tax rate, weight/dimensions, BOM bundles) while keeping a compatibility mapper for storefront components. |
| 8 | **Existing Shopping Cart** | [`CartProvider`](components/cart/CartProvider.tsx:78) (`useOptimistic`), [`CartDrawer`](components/cart/CartDrawer.tsx:11), [`CartPageClient`](components/cart/CartPageClient.tsx:9), and [`app/actions/cart.ts`](app/actions/cart.ts:1) (`httpOnly` cookie). | **Preserve intact.** Repoint [`app/actions/cart.ts`](app/actions/cart.ts:1) to the internal commerce engine and point `cart.checkoutUrl` to `/checkout`. |
| 9 | **Existing Checkout** | Currently disabled when Shopify token is absent; redirects to external `cart.checkoutUrl` when present. | Build native Colombian checkout (`/checkout`) with stock validation, transactional inventory reservation, shipping quotation, discount code validation, and Wompi / Mercado Pago adapters. |
| 10 | **Existing Order Management** | None. | Implement full Order lifecycle (`ORD-2026-000001`), separate order/payment/fulfillment statuses, split fulfillments, timeline events, and manual/draft orders. |
| 11 | **Payment Integrations** | None. | Implement modular `PaymentProvider` interface with **Wompi** and **Mercado Pago** adapters, HMAC webhook signature verification, and idempotent payment confirmation. |
| 12 | **UI Component Libraries** | Custom components in `components/ui/*` ([`Icons.tsx`](components/ui/Icons.tsx:1), [`Reveal.tsx`](components/ui/Reveal.tsx:1)) + GSAP animations. | Build reusable enterprise Admin UI components (DataTables, Filters, Saved Views, Modals, Drawers, Timelines, KPI Cards, Charts) with Spanish labels. |
| 13 | **State Management** | React 19 Context + `useOptimistic` + `useTransition` in [`CartProvider`](components/cart/CartProvider.tsx:78). | Preserve for storefront cart; add real-time event subscription (WebSocket / SSE) for admin & live storefront stock updates. |
| 14 | **API Conventions** | Server Actions + Next.js Route Handlers. | Standardize REST/JSON endpoints + DTO validation + structured error responses + WebSocket gateway for real-time operational events. |
| 15 | **Existing Tests** | None in [`package.json`](package.json:4). | Add unit, integration, concurrency (last-unit race condition), webhook idempotency, and E2E test suites. |
| 16 | **Deployment Configuration** | [`next.config.ts`](next.config.ts:1) with `cacheLife.catalog` and `cdn.shopify.com` remote image pattern. | Add Docker Compose (`postgres`, `redis` optional, app/api services), health check endpoints, and environment validation. |
| 17 | **Environment Variables** | [`.env.example`](.env.example:1) with Shopify Storefront & Analytics keys. | Expand `.env.example` with `DATABASE_URL`, `JWT_SECRET`, `TRACKING_TOKEN_SECRET`, `WOMPI_*`, `MERCADOPAGO_*`, `ENVIA_*`, `DEFAULT_CURRENCY=COP`. |
| 18 | **Existing Design System** | Tailwind CSS v4 in [`app/globals.css`](app/globals.css:1) (`bone`, `ink`, `sage`, `char`, `Geist`, `Inter_Tight`). | Preserve storefront aesthetic; style `/admin` with high-contrast enterprise Slate/Navy (`#0F172A`), Primary Blue (`#2563EB`), Cyan (`#06B6D4`), Success Green (`#16A34A`), and Light Slate (`#F8FAFC`). |
| 19 | **Current Error Handling** | Custom [`ShopifyError`](lib/shopify/client.ts:30) and inline form field errors in [`submitB2BInquiryAction()`](app/actions/contact.ts:21). | Add centralized domain exception handling, correlation IDs, and immutable audit logs. |
| 20 | **Technical Debt Identified** | Mock products in [`lib/shopify/mock.ts`](lib/shopify/mock.ts:15) use `USD` instead of `COP`; [`formatMoney()`](lib/utils/index.ts:9) defaults to `en-US` instead of `es-CO`; Shopify coupling in [`lib/shopify/index.ts`](lib/shopify/index.ts:1). | Switch primary currency to `COP` (`es-CO`), decouple from Shopify dependency, and back all catalog/cart/order reads with the transactional database. |

---

## 2. Target System Architecture

```mermaid
flowchart TB
    subgraph ClientLayer[Capa de Clientes React y Next.js]
        SF[Storefront Publico Quavite]
        CART[Carrito Existente CartProvider y CartDrawer]
        CHK[Checkout Nativo COP /checkout]
        TRK[Rastreo Publico Seguro /rastrear]
        ADM[Panel Administrativo /admin]
    end

    subgraph CoreBackend[Motor Central de Comercio y Operaciones]
        AUTH[Seguridad RBAC y Tokens Firmados]
        CAT[Modulo Productos Variantes y Kits BOM]
        INV[Motor de Inventario y Ledger Inmutable]
        WMS[Modulo Bodegas y Transferencias]
        PO[Modulo Proveedores y Ordenes de Compra]
        ORD[Modulo Ventas Pedidos y Devoluciones RMA]
        PAY[Adaptadores de Pago Wompi y Mercado Pago]
        SHP[Adaptadores Logistica Envia Coordinadora Servientrega]
        BI[Analitica Financiera y Operativa Real]
        RT[Gateway Tiempo Real WebSockets y Outbox]
    end

    subgraph DataLayer[Persistencia Transaccional ACID]
        PG[PostgreSQL Base de Datos Principal]
    end

    SF --> CAT
    CART --> ORD
    CHK --> INV
    CHK --> PAY
    TRK --> SHP
    ADM --> AUTH
    ADM --> CAT
    ADM --> INV
    ADM --> WMS
    ADM --> PO
    ADM --> ORD
    ADM --> SHP
    ADM --> BI
    CAT --> PG
    INV --> PG
    WMS --> PG
    PO --> PG
    ORD --> PG
    PAY --> PG
    SHP --> PG
    PG --> RT
    RT --> ADM
    RT --> SF
    RT --> TRK
```

---

## 3. Core Engineering Specifications

### 3.1 Inventory Ledger & Accounting Invariant
For every `(variant_id, warehouse_id)` record in `InventoryLevel`:
$$\text{On Hand} = \text{Available} + \text{Committed} + \text{Unavailable}$$
where:
$$\text{Unavailable} = \text{Reserved} + \text{Damaged} + \text{QualityControl} + \text{SafetyStock}$$
- **Incoming** stock from approved `PurchaseOrder` or in-transit `StockTransfer` records is tracked separately and never added to `On Hand` until physical receipt is confirmed.
- **Bundle / Kit (`ProductBundleComponent`) Availability**:
  $$\text{Bundle Available} = \min_{c \in \text{Components}} \left\lfloor \frac{\text{Available}(c)}{\text{QuantityRequired}(c)} \right\rfloor$$
- Every stock mutation executes inside a `SERIALIZABLE` / `READ COMMITTED` transaction with row locks (`SELECT ... FOR UPDATE`) and writes an immutable `InventoryMovement` ledger entry (`MOV-2026-000001`).

### 3.2 Checkout, Reservation & Payment Lifecycle
```mermaid
sequenceDiagram
    participant C as Cliente Storefront
    participant B as Backend Transaccional
    participant DB as PostgreSQL Ledger
    participant P as Pasarela Wompi o MercadoPago

    C->>B: Iniciar Checkout con Carrito Existente
    B->>DB: Bloquear filas InventoryLevel y validar precios COP
    DB-->>B: Crear InventoryReservation con expiracion y mover Available a Reserved
    B->>P: Crear Intento de Pago con referencia unica
    P-->>C: Redireccion o Widget de Pago
    P->>B: Webhook firmado de confirmacion de pago
    B->>DB: Verificar firma e idempotencia de evento
    B->>DB: Convertir Reserved a Committed y marcar Pedido como Pagado
    B-->>C: Confirmacion de Pedido ORD-2026-XXXXXX y link /rastrear
```

### 3.3 Database Sequences & Reference Formats
All human-readable references use atomic PostgreSQL sequences (never `MAX(id) + 1`):
- Products: `FIL-001`, `FIL-002`, `CAR-001`, `KIT-001`
- Inventory Movements: `MOV-2026-000001`
- Purchase Orders: `PO-2026-000001`
- Warehouse Transfers: `TRF-2026-000001`
- Sales Orders: `ORD-2026-000001`
- Shipments: `SHP-2026-000001`
- Returns (RMA): `RMA-2026-000001`

### 3.4 Administrative Panel (`/admin`) & Public Tracking (`/rastrear`)
- **All UI in Spanish** (`Panel de Control`, `Pedidos`, `Productos`, `Inventario`, `Bodegas`, `Compras y Proveedores`, `Clientes`, `Envíos y Logística`, `Devoluciones y Garantías`, `Descuentos`, `Analítica`, `Configuración`).
- **Public Tracking (`/rastrear`)**: Requires either a signed cryptographic token (`/rastrear?token=...`) or `Número de Pedido + Correo Electrónico / Teléfono` verification so predictable order numbers never leak private customer PII. Never fabricates GPS coordinates or fake carrier tracking numbers.

---

## 4. Phased Implementation Roadmap

- **Phase 1**: Repository audit, architecture alignment, database setup, and sequence/migration infrastructure.
- **Phase 2**: Database schema, immutable inventory ledger, multi-warehouse stock engine, and BOM bundle calculation engine.
- **Phase 3**: Product catalog (`FIL-001`, `CAR-001`, `KIT-001`), variants, CSV import/export, warehouses, suppliers, and purchase orders (`PO-2026-XXXXXX`).
- **Phase 4**: Native integration with existing [`CartProvider`](components/cart/CartProvider.tsx:78) / [`app/actions/cart.ts`](app/actions/cart.ts:1), native `/checkout` in COP, inventory reservations, Wompi & Mercado Pago payment adapters, and order lifecycle (`ORD-2026-XXXXXX`).
- **Phase 5**: Enterprise Admin Panel (`/admin`) for Dashboard, Products, Inventory, Warehouses, Purchasing, and Orders.
- **Phase 6**: Shipping & Fulfillment engine, Colombian carrier adapter architecture (`Envia.com`, `Coordinadora`, `Servientrega`, `Inter Rapidísimo` + manual contingency mode), `/admin/shipping`, and public `/rastrear`.
- **Phase 7**: Customer CRM, Returns & RMA inspection workflow (`RMA-2026-XXXXXX`), Discount engine, and Financial/Operational Analytics Dashboard.
- **Phase 8**: Real-time updates (WebSockets/SSE + Outbox pattern), automated workflow notifications, and RBAC security guards.
- **Phase 9**: Automated test suite (concurrency, idempotency, bundles, RBAC, tracking security) and production deployment configuration.
