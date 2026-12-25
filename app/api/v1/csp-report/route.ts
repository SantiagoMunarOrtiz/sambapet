import { NextResponse, type NextRequest } from "next/server";
import { checkEndpointRateLimit, extractTrustedClientIp } from "@/lib/commerce/auth";

/**
 * Lightweight CSP telemetry collector (`POST /api/v1/csp-report`).
 * Accepts `application/csp-report` and `application/reports+json` payloads
 * without persisting customer PII or blocking client rendering.
 */
export async function POST(req: NextRequest) {
  const ip = extractTrustedClientIp(req.headers);
  const rate = checkEndpointRateLimit(`csp-report:${ip}`, 60, 60_000);
  if (!rate.allowed) {
    return new NextResponse(null, {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(rate.retryAfterSeconds),
      },
    });
  }

  try {
    await req.text();
  } catch {
    // Ignore malformed report payloads
  }

  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET() {
  return NextResponse.json(
    { ok: true, endpoint: "csp-report", entity: "SAMBA PET S.A.S." },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
