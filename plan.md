# Plan Maestro de Auditoría y Mejora Móvil + Estrategia de Conversión · VIDECOL Colombia

El informe completo de la **Auditoría y Mejora Integral de la Tienda Móvil y Sincronización E2E de Ventas de VIDECOL** (7 secciones completas, inventario de 27 rutas móviles, acortamiento del flujo de compra, métricas Core Web Vitals en 4G lento, automatización de carritos y reposición de cartuchos Aragon 90/180/365 días, verificación de dinero e inventario en 10 escenarios críticos, RBAC móvil y decisión independiente de habilitación) se encuentra documentado en:

- [`plans/auditoria-ventas-mobile.md`](plans/auditoria-ventas-mobile.md:1)

---

## Resumen Ejecutivo de Estado Actual (25 de Noviembre de 2026)

1. **Versión y Base de Datos:**
   - Rama: `sec/videcol-checkout-e2e-audit-20261124` sincronizada con `main` en `https://www.videcol.com`.
   - Base de datos: **Neon Serverless PostgreSQL 18.7 (`Filtros-Agua`)** con persistencia permanente de productos, inventario, pedidos y cuentas administrativas a través de redeploys (`dynamic = "force-dynamic"`, `ensureHydrated(true)`, `syncRelationalTables: true`).
   - Suite de pruebas: **41/41 pruebas TAP aprobadas (0 fallos)** incluyendo el **Subtest 32** (recorrido completo en Android con conexión 4G lenta → abandono de carrito → recuperación desde el correo → pago con doble webhook `APPROVED` idempotente → 1 única venta, 1 único movimiento `SALE_COMMIT`, 1 única confirmación, cancelación automática del segundo recordatorio de abandono y recordatorio configurable de reposición de cartucho a 90/180/365 días).

2. **Navegación, Estudios de Laboratorio y Estrategia de Conversión Móvil:**
   - **Menú principal y móvil:** `Filtros de agua y cartuchos` (con botones directos `Comprar filtro Geyser Euro` y `Comprar cartucho de repuesto`), `Desechables ecológicos`, `Estudios de Laboratorio` (`/#estudios-laboratorio`), `Quiero ser distribuidor` y botón visible `Rastrear mi pedido` (`/rastrear`) junto a `Mi cuenta`.
   - **Anuncio Flotante de Oferta de 3 Días (`00 : 00 : 00 : 00`):** Marcador digital regresivo (`DÍAS : HORAS : MIN : SEG`) con auto-reinicio al llegar a cero y activación en 1 clic del bono `VIDECOL5` (`$319.999` → **`$303.999 COP`** en el filtro `FIL-001-IND`).
   - **Sección Interactiva de 6 Estudios de Laboratorio + 2.º Video de Filtración en Vivo:**
     1. *Ensayo de eficacia de filtración* (`99 % a 150 L · 95 % a 1.000 L · 95 % a 3.000 L` a `hasta 0,5 L/min`, Manual Geyser pág. 35).
     2. *Análisis fisicoquímico y microbiológico* (retención de bacterias + plata activa `Ag+`, referencia *Institut Pasteur de Lille* y *OMS*).
     3. *Estudio de reducción de contaminantes* (cloro, metales pesados, pesticidas y microplásticos, referencia *US EPA* y *CDC*).
     4. *Ensayo de vida útil (3.000 L)* (equivalente a 150 botellones con regeneración cada `300–500 L`).
     5. *Estudio comparativo de laboratorio (Antes vs. Después)* (agua amarilla/clorada vs. agua 100 % cristalina).
     6. *Certificación NSF/ANSI y Estándares* (grado alimenticio libre de BPA, hasta 7 Atm, referencia *NSF International*).
   - **Compatibilidad Universal:** Destacado en portada, estudios, pestañas y fichas que **sirve para todo tipo de filtro y grifo de cocina** (incluye kit de adaptadores universales `M22 × 1`, `M24 × 1` y acoples estándar).
