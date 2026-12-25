import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isExecutiveAdminRole,
  validateActiveStaffSession,
  verifySessionToken,
} from "@/lib/commerce/auth";
import { commerceDb, inspectStorageAdapter } from "@/lib/commerce/db";
import { verifyPostgresDatabaseHealth } from "@/lib/commerce/postgres";

/**
 * Production Database Observability & Health Check Endpoint (`GET /api/v1/health/db`)
 * - VULN-09 Remediation: Unauthenticated requests receive ONLY minimal health status
 *   (`{ ok, status, checkedAt }`) without exposing table counts, database names, or version strings.
 * - Authenticated Super Admin (OWNER) or Admin Pro (ADMIN_PRO) sessions receive full diagnostics.
 */
export async function GET() {
  const adapterInfo = inspectStorageAdapter();
  const pgHealth = await verifyPostgresDatabaseHealth();
  const isHealthy = pgHealth.ok && adapterInfo.productionReady;

  const store = await cookies();
  const h = await headers();
  const rawToken = store.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  const parsed = verifySessionToken(rawToken);
  const { staffAccounts, revokedList } = commerceDb.read((db) => ({
    staffAccounts: db.staffAccounts ?? [],
    revokedList: db.revokedSessionIds ?? [],
  }));
  const session = validateActiveStaffSession(
    parsed,
    staffAccounts,
    revokedList,
    h.get("user-agent"),
  );
  const isExecutive = Boolean(session && isExecutiveAdminRole(session.role));

  if (!isExecutive) {
    return NextResponse.json(
      {
        ok: isHealthy,
        status: isHealthy ? "operational" : "degraded",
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

  return NextResponse.json(
    {
      ok: isHealthy,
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
        "Cache-Control": "private, no-store, max-age=0",
      },
    },
  );
}
