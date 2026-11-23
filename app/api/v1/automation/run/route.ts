import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import {
  hasPermission,
  validateActiveStaffSession,
  verifySessionToken,
} from "@/lib/commerce/auth";
import {
  DEFAULT_AUTOMATION_RULES,
  runAutomationWorkflows,
  runFullEndToEndAutomationPipeline,
} from "@/lib/commerce/automation";
import { commerceDb } from "@/lib/commerce/db";

function isAuthorizedAutomationRequest(req: NextRequest, sessionCookie?: string): {
  authorized: boolean;
  actorEmail: string;
} {
  const rawSession = verifySessionToken(sessionCookie);
  const { staffAccounts, revokedList } = commerceDb.read((db) => ({
    staffAccounts: db.staffAccounts ?? [],
    revokedList: db.revokedSessionIds ?? [],
  }));
  const session = validateActiveStaffSession(
    rawSession,
    staffAccounts,
    revokedList,
    req.headers.get("user-agent"),
  );
  if (session && hasPermission(session.role, "inventory:write")) {
    return { authorized: true, actorEmail: session.email };
  }

  const configuredSecret = process.env.AUTOMATION_CRON_SECRET?.trim();
  const providedSecret = req.headers.get("x-automation-secret")?.trim();
  if (
    configuredSecret &&
    providedSecret &&
    configuredSecret.length === providedSecret.length &&
    crypto.timingSafeEqual(
      Buffer.from(configuredSecret, "utf8"),
      Buffer.from(providedSecret, "utf8"),
    )
  ) {
    return { authorized: true, actorEmail: "cron-automation@quavite.co" };
  }

  return { authorized: false, actorEmail: "anonymous" };
}

export async function GET(req: NextRequest) {
  const store = await cookies();
  const auth = isAuthorizedAutomationRequest(
    req,
    store.get("quavite_admin_session")?.value,
  );
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "No autorizado: se requiere sesión administrativa activa." },
      { status: 401 },
    );
  }

  return NextResponse.json({
    ok: true,
    rules: DEFAULT_AUTOMATION_RULES,
  });
}

export async function POST(req: NextRequest) {
  const store = await cookies();
  const auth = isAuthorizedAutomationRequest(
    req,
    store.get("quavite_admin_session")?.value,
  );
  if (!auth.authorized) {
    return NextResponse.json(
      {
        ok: false,
        error: "No autorizado: se requiere sesión administrativa con permiso inventory:write.",
      },
      { status: 401 },
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      mode?: "RULES_ONLY" | "FULL_E2E_PIPELINE";
    };

    const report =
      body.mode === "FULL_E2E_PIPELINE"
        ? await runFullEndToEndAutomationPipeline(auth.actorEmail)
        : await runAutomationWorkflows({
            advanceShipments: true,
            autoReceivePendingPOs: true,
            actorEmail: auth.actorEmail,
          });

    return NextResponse.json({
      ok: true,
      report,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Error ejecutando motor de automatización.",
      },
      { status: 400 },
    );
  }
}
