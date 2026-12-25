import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  hasPermission,
  validateActiveStaffSession,
  verifySessionToken,
} from "@/lib/commerce/auth";
import {
  DEFAULT_AUTOMATION_RULES,
  runAutomationWorkflows,
  runFullEndToEndAutomationPipeline,
  runSafeProductionReconciliationWorkflows,
} from "@/lib/commerce/automation";
import { commerceDb } from "@/lib/commerce/db";

function timingSafeMatch(secretA?: string | null, secretB?: string | null): boolean {
  const a = (secretA ?? "").trim();
  const b = (secretB ?? "").trim();
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

function isAuthorizedAutomationRequest(req: NextRequest, sessionCookie?: string): {
  authorized: boolean;
  isCronBearer: boolean;
  actorEmail: string;
} {
  // 1. Check Bearer CRON_SECRET / AUTOMATION_CRON_SECRET or x-automation-secret first (works with /admin closed!)
  const authHeader = req.headers.get("authorization")?.trim() ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerSecret = req.headers.get("x-automation-secret")?.trim() ?? "";
  const providedSecret = bearerToken || headerSecret;

  const cronSecret = process.env.CRON_SECRET?.trim();
  const automationSecret = process.env.AUTOMATION_CRON_SECRET?.trim();

  if (
    providedSecret &&
    ((cronSecret && timingSafeMatch(cronSecret, providedSecret)) ||
      (automationSecret && timingSafeMatch(automationSecret, providedSecret)))
  ) {
    return {
      authorized: true,
      isCronBearer: true,
      actorEmail: "cron-reconciliation@sambapet.co",
    };
  }

  // 2. Check active MFA-verified AdminSession when invoked manually from /admin
  if (sessionCookie) {
    const rawSession = verifySessionToken(sessionCookie);
    if (rawSession) {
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
        return { authorized: true, isCronBearer: false, actorEmail: session.email };
      }
    }
  }

  return { authorized: false, isCronBearer: false, actorEmail: "anonymous" };
}

async function extractSessionCookieSafe(req: NextRequest): Promise<string | undefined> {
  const fromReq = req.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (fromReq) return fromReq;
  try {
    const store = await cookies();
    return store.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  } catch {
    return undefined;
  }
}

export async function GET(req: NextRequest) {
  const sessionCookie = await extractSessionCookieSafe(req);
  const auth = isAuthorizedAutomationRequest(req, sessionCookie);
  if (!auth.authorized) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "No autorizado: se requiere Authorization Bearer (CRON_SECRET / AUTOMATION_CRON_SECRET) o sesión administrativa activa.",
      },
      { status: 401 },
    );
  }

  // Vercel Cron invokes GET with Authorization: Bearer <CRON_SECRET> -> run safe reconciliation (zero fake guides!)
  if (auth.isCronBearer || req.nextUrl.searchParams.get("reconcile") === "1") {
    const reconciliation = await runSafeProductionReconciliationWorkflows();
    return NextResponse.json({
      ok: true,
      mode: "SAFE_PRODUCTION_RECONCILIATION",
      reconciliation,
    });
  }

  return NextResponse.json({
    ok: true,
    rules: DEFAULT_AUTOMATION_RULES,
  });
}

export async function POST(req: NextRequest) {
  const sessionCookie = await extractSessionCookieSafe(req);
  const auth = isAuthorizedAutomationRequest(req, sessionCookie);
  if (!auth.authorized) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "No autorizado: se requiere Authorization Bearer (CRON_SECRET / AUTOMATION_CRON_SECRET) o sesión administrativa con permiso inventory:write.",
      },
      { status: 401 },
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      mode?: "SAFE_RECONCILIATION" | "RULES_ONLY" | "FULL_E2E_PIPELINE";
    };

    if (auth.isCronBearer || !body.mode || body.mode === "SAFE_RECONCILIATION") {
      const reconciliation = await runSafeProductionReconciliationWorkflows();
      return NextResponse.json({
        ok: true,
        mode: "SAFE_PRODUCTION_RECONCILIATION",
        reconciliation,
      });
    }

    if (process.env.NODE_ENV === "production") {
      const reconciliation = await runSafeProductionReconciliationWorkflows();
      return NextResponse.json({
        ok: true,
        mode: "SAFE_PRODUCTION_RECONCILIATION",
        reconciliation,
      });
    }

    const report =
      body.mode === "FULL_E2E_PIPELINE"
        ? await runFullEndToEndAutomationPipeline(auth.actorEmail)
        : await runAutomationWorkflows({
            advanceShipments: false,
            autoReceivePendingPOs: false,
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
        error: err instanceof Error ? err.message : "Error ejecutando motor de conciliación.",
      },
      { status: 400 },
    );
  }
}
