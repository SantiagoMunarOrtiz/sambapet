# Plan Maestro Final (`plans/planFinal.md`) — VIDECOL / Quavite Colombia

> Copia sincronizada en `./plans/planFinal.md` del plan maestro [`planFinal.md`](planFinal.md:1).

## Resumen de Ejecución en 6 Fases

1. **Fase 1 — Dónde viven los datos de producción:**
   - Auditoría de [`lib/commerce/db.ts`](lib/commerce/db.ts:25), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:391), [`lib/commerce/events.ts`](lib/commerce/events.ts:6), [`lib/commerce/seed.ts`](lib/commerce/seed.ts:392) y [`prisma/schema.prisma`](prisma/schema.prisma:1).
   - Bloqueo inter-proceso en disco y persistencia de sesiones revocadas + outbox dentro del estado transaccional para garantizar consistencia entre procesos independientes, identificando el requisito de PostgreSQL/Redis para entornos Serverless multi-instancia (Vercel).
2. **Fase 2 — `OWNER` como único rol con control total:**
   - Vinculación de propiedad a `CANONICAL_OWNER_ID` (`usr-super-admin`), migración de `ADMIN` a acceso operativo, protección del `OWNER` contra edición/eliminación/suspensión ordinaria, alcance por bodega (`assignedWarehouseId`) para `INVENTORY_MANAGER` y `WAREHOUSE_OPERATOR`, e invalidación/degradación inmediata de sesiones activas al suspender o cambiar de rol.
3. **Fase 3 — Sincronización Tienda ↔ Admin:**
   - Verificación de [`getProducts()`](lib/shopify/index.ts:46) y [`getProduct()`](lib/shopify/index.ts:73) a través de [`mapEnterpriseProductToStorefrontProduct()`](lib/commerce/engine.ts:4350), separación de `ACTIVE` / `DRAFT` / `ARCHIVED` frente al estado de stock, validación de carrito (`quavite_dev_cart`), reseñas verificadas (`/resenas`) y canal mayorista (`/distribuidores`).
4. **Fase 4 — Verificación de Inventario por SKU, Componente BOM y Bodega:**
   - Secuencia exacta para pack `CAR-001` (`10/10/0/0 → 10/7/3/0 → 10/7/0/3 → 7/7/0/0` y `10/10/0/0`), receta BOM de `FIL-001` y conversión `10x50 = 500` de `ECO-001`.
5. **Fase 5 — Prueba de los 5 Modos de Checkout y Conciliación Monetaria ($300.000 COP + $15.000 COP flete):**
   - `ONLINE_WOMPI` (`300.000 / 0`), `ONLINE_MP` (`300.000 / 0`), `ONLINE_TRANSFER` (`300.000 / 0`), `COD_SHIPPING_PREPAID` (`15.000 / 300.000` = `1.500.000` centavos Wompi) y `COD_FULL_ON_DELIVERY` (`0 / 315.000`).
6. **Fase 6 — Verificación Operativa y Reporte Final:**
   - Entrega del informe completo en [`plans/validacion-tienda-y-permisos.md`](plans/validacion-tienda-y-permisos.md).
