import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  validateActiveStaffSession,
  verifySessionToken,
} from "@/lib/commerce/auth";
import { commerceDb } from "@/lib/commerce/db";
import { eventBus } from "@/lib/commerce/events";

/**
 * Protected real-time event polling endpoint for the Administrative Operations Center.
 * Requires a valid signed `sambapet_admin_session` cookie on the current request,
 * verified against active staff accounts, cross-instance `revokedSessionIds`, and User-Agent binding.
 */
export async function GET() {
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
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "No autorizado: sesión administrativa requerida." },
      { status: 401, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }

  const recent = eventBus.getRecent(10);
  return NextResponse.json(
    {
      ok: true,
      latest: recent[0] ?? null,
      recent,
      timestamp: Date.now(),
    },
    {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    },
  );
}
