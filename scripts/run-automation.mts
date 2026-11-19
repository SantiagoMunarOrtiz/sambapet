import { runFullEndToEndAutomationPipeline } from "../lib/commerce/automation";
import { commerceDb } from "../lib/commerce/db";
import { computeEnterpriseAnalytics } from "../lib/commerce/engine";

async function main() {
  console.log("==================================================================");
  console.log("⚡ QUAVITE ENTERPRISE — MOTOR DE AUTOMATIZACIÓN E2E EN EJECUCIÓN");
  console.log("==================================================================");

  const report = await runFullEndToEndAutomationPipeline("cli-automator@quavite.co");

  console.log(`\n✓ Total de acciones automáticas ejecutadas: ${report.totalActionsTriggered}\n`);
  for (const [idx, step] of report.steps.entries()) {
    console.log(
      `  ${String(idx + 1).padStart(2, "0")}. [${step.ruleId}] ${step.reference ?? "OK"} -> ${step.actionTaken}`,
    );
  }

  const summary = commerceDb.read((db) => ({
    analytics: computeEnterpriseAnalytics(db),
    ordersCount: db.orders.length,
    shipmentsCount: db.shipments.length,
    poCount: db.purchaseOrders.length,
    transferCount: db.stockTransfers.length,
    movementsCount: db.inventoryMovements.length,
    auditCount: db.auditLogs.length,
  }));

  console.log("\n------------------------------------------------------------------");
  console.log("📊 ESTADO OPERATIVO ACTUALIZADO Y AUDITADO:");
  console.log(`   • Ventas Netas Acumuladas : $${summary.analytics.netSalesCop.toLocaleString("es-CO")} COP`);
  console.log(`   • Pedidos Procesados (ORD): ${summary.ordersCount}`);
  console.log(`   • Envíos / Guías (SHP)    : ${summary.shipmentsCount}`);
  console.log(`   • Órdenes de Compra (PO)  : ${summary.poCount}`);
  console.log(`   • Traslados Bodega (TRF)  : ${summary.transferCount}`);
  console.log(`   • Movimientos Ledger (MOV): ${summary.movementsCount}`);
  console.log(`   • Registros Auditoría     : ${summary.auditCount}`);
  console.log("==================================================================\n");
}

main().catch((err) => {
  console.error("Error en automatización:", err);
  process.exit(1);
});
