import { NextResponse } from "next/server";
import { inspectStorageAdapter } from "@/lib/commerce/db";
import { verifyPostgresDatabaseHealth } from "@/lib/commerce/postgres";

/**
 * Production Database Observability & Health Check Endpoint (`GET /api/v1/health/db`)
 * Verifies live connectivity to the `Filtros-Agua` Neon PostgreSQL database, applied
 * schema migrations, and normalized table row counts without exposing any secrets.
 */
export async function GET() {
  const adapterInfo = inspectStorageAdapter();
  const pgHealth = await verifyPostgresDatabaseHealth();

  return NextResponse.json(
    {
      ok: pgHealth.ok && adapterInfo.productionReady,
      adapter: adapterInfo.adapter,
      isSharedAcrossInstances: adapterInfo.isSharedAcrossInstances,
      productionReady: adapterInfo.productionReady,
      postgres: {
        connected: pgHealth.ok,
        database: pgHealth.database,
        schema: pgHealth.schema,
        pgVersion: pgHealth.pgVersion,
        migrationVersion: pgHealth.migrationVersion,
        migrationChecksum: pgHealth.migrationChecksum,
        stateVersion: pgHealth.stateVersion,
        latencyMs: pgHealth.latencyMs,
        tableCounts: pgHealth.tableCounts,
        error: pgHealth.error,
      },
      checkedAt: new Date().toISOString(),
    },
    {
      status: pgHealth.ok ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    },
  );
}
