import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { verifySessionToken } from "@/lib/commerce/auth";
import { eventBus } from "@/lib/commerce/events";

/**
 * Protected real-time event polling endpoint for the Administrative Operations Center.
 * Requires a valid signed `quavite_admin_session` cookie.
 */
export async function GET() {
  const store = await cookies();
  const session = verifySessionToken(store.get("quavite_admin_session")?.value);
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
